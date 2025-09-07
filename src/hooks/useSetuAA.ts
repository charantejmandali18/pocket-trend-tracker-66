import { useState, useEffect } from 'react';
import { useToast } from '@/hooks/use-toast';
import { 
  setuAccountAggregatorService, 
  type SetuConsentRequest, 
  type SetuAccount, 
  type SetuTransaction 
} from '@/services/setuAccountAggregator';
import { useApp } from '@/contexts/AppContext';
import { addFinancialAccount, addStoredTransaction } from '@/utils/storageService';

export const useSetuAA = () => {
  const { user, refreshData } = useApp();
  const { toast } = useToast();
  
  const [consentRequests, setConsentRequests] = useState<SetuConsentRequest[]>([]);
  const [setuAccounts, setSetuAccounts] = useState<SetuAccount[]>([]);
  const [setuTransactions, setSetuTransactions] = useState<SetuTransaction[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  // Load data on mount
  useEffect(() => {
    if (user) {
      loadAllData();
    }
  }, [user]);

  const loadAllData = async () => {
    if (!user) return;
    
    try {
      setIsLoading(true);
      
      const [consents, accounts, transactions] = await Promise.all([
        setuAccountAggregatorService.getConsentRequests(user.id),
        setuAccountAggregatorService.getAccounts(user.id),
        setuAccountAggregatorService.getTransactions(user.id),
      ]);
      
      setConsentRequests(consents);
      setSetuAccounts(accounts);
      setSetuTransactions(transactions);
      
    } catch (error) {
      console.error('Error loading Setu AA data:', error);
      toast({
        title: "Error",
        description: "Failed to load Account Aggregator data",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Start consent flow
  const initiateConsent = async (mobileNumber: string, purpose?: string) => {
    if (!user) {
      toast({
        title: "Authentication Required",
        description: "Please log in to connect your bank accounts",
        variant: "destructive",
      });
      return null;
    }

    try {
      setIsProcessing(true);
      
      const { consentHandle, redirectUrl } = await setuAccountAggregatorService.initiateConsent(
        user.id,
        mobileNumber,
        purpose
      );

      toast({
        title: "Consent Initiated",
        description: "Redirecting you to approve access to your bank accounts",
      });

      // Open consent approval page
      window.open(redirectUrl, '_blank', 'width=800,height=600,scrollbars=yes,resizable=yes');
      
      // Reload consent requests
      await loadConsentRequests();
      
      return { consentHandle, redirectUrl };
      
    } catch (error) {
      console.error('Error initiating consent:', error);
      toast({
        title: "Error",
        description: "Failed to initiate consent request",
        variant: "destructive",
      });
      return null;
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle consent callback (when user approves/rejects)
  const handleConsentCallback = async (consentId: string, success: boolean = true) => {
    if (!user) {
      console.error('No user found for consent callback');
      return false;
    }

    try {
      setIsProcessing(true);
      console.log(`🔄 Starting consent callback for user ${user.id}, consent ${consentId}, success: ${success}`);
      
      const result = await setuAccountAggregatorService.processConsentCallback(consentId, success);
      console.log('✅ Consent callback result:', result);
      
      const { consentId: processedId, status } = result;
      
      if (status === 'ACTIVE') {
        console.log('🎉 Consent approved successfully');
        toast({
          title: "Consent Approved",
          description: "Successfully connected to your bank accounts. You can now sync your data from the Profile page.",
        });
        
        // Skip automatic sync to avoid authentication issues
        // Users can manually sync from Profile page
        
      } else if (status === 'REJECTED') {
        console.log('❌ Consent was rejected');
        toast({
          title: "Consent Rejected",
          description: "You have rejected the consent request",
          variant: "destructive",
        });
      } else {
        console.log(`ℹ️ Consent status: ${status}`);
        toast({
          title: "Consent Status",
          description: `Consent status: ${status}`,
        });
      }
      
      console.log('🔄 Reloading consent requests...');
      await loadConsentRequests();
      console.log('✅ Consent callback completed successfully');
      return true;
      
    } catch (error) {
      console.error('❌ Error handling consent callback:', error);
      console.error('Error details:', {
        message: error.message,
        stack: error.stack,
        consentId,
        userId: user.id,
        success
      });
      
      toast({
        title: "Error",
        description: `Failed to process consent callback: ${error.message}`,
        variant: "destructive",
      });
      return false;
    } finally {
      setIsProcessing(false);
    }
  };

  // Sync data from all active consents
  const syncData = async () => {
    if (!user) {
      toast({
        title: "Authentication Required",
        description: "Please log in to sync your bank data",
        variant: "destructive",
      });
      return;
    }

    try {
      setIsProcessing(true);
      
      const result = await setuAccountAggregatorService.syncAllData(user.id);
      
      if (result.errors.length > 0) {
        // Check if it's an expired consent issue
        const hasExpiredConsent = result.errors.some(error => 
          error.includes('expired') || error.includes('No active consents found')
        );
        
        if (hasExpiredConsent) {
          toast({
            title: "Consents Expired",
            description: "Your Account Aggregator consents have expired. Please create a new consent request to reconnect your accounts.",
            variant: "destructive",
          });
        } else {
          toast({
            title: "Sync Issues",
            description: `Some issues occurred during sync. Check console for details.`,
            variant: "destructive",
          });
        }
        console.error('Sync errors:', result.errors);
      } else {
        toast({
          title: "Sync Successful",
          description: `Synced ${result.accountsCount} accounts and ${result.transactionsCount} transactions`,
        });
      }
      
      // Reload all data
      await loadAllData();
      
      // Don't automatically integrate - let user manually integrate when accounts are ready
      // await integrateWithFinancialSystem();
      
    } catch (error) {
      console.error('Error syncing data:', error);
      toast({
        title: "Error",
        description: "Failed to sync Account Aggregator data",
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  // Integrate Setu AA data with existing financial system - only ready accounts
  const integrateWithFinancialSystem = async () => {
    if (!user) return;

    try {
      // Convert only ready Setu accounts to financial accounts (with validation)
      const financialAccounts = await setuAccountAggregatorService.convertToFinancialAccounts(user.id);
      
      if (financialAccounts.length === 0) {
        toast({
          title: "No Ready Accounts",
          description: "No accounts are ready for integration yet. Please wait for accounts to fully sync before integrating.",
          variant: "destructive",
        });
        return;
      }
      
      let accountsCreated = 0;
      for (const account of financialAccounts) {
        try {
          // Check if account already exists
          const exists = await checkAccountExists(account.external_id);
          if (!exists) {
            await addFinancialAccount(
              user.id,
              account.name,
              account.type,
              account.balance,
              {
                bank_name: account.bank_name,
                account_number_partial: account.account_number_partial,
                data_source: account.data_source,
                external_id: account.external_id,
                metadata: account.metadata,
              }
            );
            accountsCreated++;
          }
        } catch (error) {
          console.error('Error creating financial account:', error);
        }
      }

      // Convert Setu transactions to transactions
      const transactions = await setuAccountAggregatorService.convertToTransactions(user.id);
      
      let transactionsCreated = 0;
      for (const transaction of transactions) {
        try {
          // Check if transaction already exists
          const exists = await checkTransactionExists(transaction.external_id);
          if (!exists) {
            await addStoredTransaction(
              user.id,
              transaction.amount,
              transaction.transaction_type,
              transaction.category,
              transaction.description,
              transaction.transaction_date,
              null, // group_id
              {
                data_source: transaction.data_source,
                external_id: transaction.external_id,
                metadata: transaction.metadata,
              }
            );
            transactionsCreated++;
          }
        } catch (error) {
          console.error('Error creating transaction:', error);
        }
      }

      toast({
        title: "Data Integrated",
        description: `Successfully integrated ${accountsCreated} accounts and ${transactionsCreated} transactions from Account Aggregator`,
      });
      
      // Refresh app data
      refreshData();

    } catch (error) {
      console.error('Error integrating with financial system:', error);
      toast({
        title: "Integration Error",
        description: "Failed to integrate Account Aggregator data with your financial accounts",
        variant: "destructive",
      });
    }
  };

  // Helper: Check if account already exists
  const checkAccountExists = async (externalId: string): Promise<boolean> => {
    try {
      const { supabase } = await import('@/integrations/supabase/client');
      const { data, error } = await supabase
        .from('accounts')
        .select('id')
        .eq('external_id', externalId)
        .eq('user_id', user?.id)
        .single();

      return !error && !!data;
    } catch {
      return false;
    }
  };

  // Helper: Check if transaction already exists
  const checkTransactionExists = async (externalId: string): Promise<boolean> => {
    try {
      const { supabase } = await import('@/integrations/supabase/client');
      const { data, error } = await supabase
        .from('transactions')
        .select('id')
        .eq('external_id', externalId)
        .eq('user_id', user?.id)
        .single();

      return !error && !!data;
    } catch {
      return false;
    }
  };

  // Load consent requests only
  const loadConsentRequests = async () => {
    if (!user) return;
    
    try {
      const consents = await setuAccountAggregatorService.getConsentRequests(user.id);
      setConsentRequests(consents);
    } catch (error) {
      console.error('Error loading consent requests:', error);
    }
  };

  // Get active consents
  const getActiveConsents = () => {
    return consentRequests.filter(consent => consent.status === 'ACTIVE');
  };

  // Revoke consent
  const revokeConsent = async (consentId: string) => {
    if (!user) return false;

    try {
      setIsProcessing(true);
      
      await setuAccountAggregatorService.revokeConsent(consentId);
      
      toast({
        title: "Consent Revoked",
        description: "Account Aggregator consent has been successfully revoked. Associated accounts have been deactivated.",
      });
      
      // Reload all data
      await loadAllData();
      refreshData();
      
      return true;
    } catch (error) {
      console.error('Error revoking consent:', error);
      toast({
        title: "Error",
        description: "Failed to revoke consent. Please try again.",
        variant: "destructive",
      });
      return false;
    } finally {
      setIsProcessing(false);
    }
  };

  // Get statistics
  const getStats = () => {
    const activeConsents = getActiveConsents().length;
    const totalAccounts = setuAccounts.length;
    const recentTransactions = setuTransactions.filter(txn => {
      const txnDate = new Date(txn.transaction_timestamp);
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      return txnDate >= sevenDaysAgo;
    }).length;

    return {
      activeConsents,
      totalAccounts,
      totalTransactions: setuTransactions.length,
      recentTransactions,
    };
  };

  // Clean up expired consents
  const cleanupExpiredConsents = async () => {
    if (!user) return false;

    try {
      setIsProcessing(true);
      
      const cleanedCount = await setuAccountAggregatorService.cleanupExpiredConsents(user.id);
      
      if (cleanedCount > 0) {
        toast({
          title: "Cleanup Complete",
          description: `Cleaned up ${cleanedCount} expired consent(s). UI will refresh automatically.`,
        });
        
        // Reload all data to reflect changes
        await loadAllData();
        refreshData();
      } else {
        toast({
          title: "No Cleanup Needed",
          description: "All consents are up to date.",
        });
      }
      
      return true;
    } catch (error) {
      console.error('Error cleaning up expired consents:', error);
      toast({
        title: "Cleanup Error",
        description: "Failed to clean up expired consents. Please try again.",
        variant: "destructive",
      });
      return false;
    } finally {
      setIsProcessing(false);
    }
  };

  return {
    // Data
    consentRequests,
    setuAccounts,
    setuTransactions,
    isLoading,
    isProcessing,
    
    // Actions
    initiateConsent,
    handleConsentCallback,
    syncData,
    revokeConsent,
    integrateWithFinancialSystem,
    loadAllData,
    cleanupExpiredConsents,
    
    // Computed
    getActiveConsents,
    getStats,
    
    // Status checks
    hasActiveConsent: getActiveConsents().length > 0,
    hasAccounts: setuAccounts.length > 0,
    hasTransactions: setuTransactions.length > 0,
  };
};