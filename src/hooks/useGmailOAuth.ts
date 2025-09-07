// DEPRECATED: This file is kept for backward compatibility but Gmail OAuth functionality 
// has been replaced with Setu Account Aggregator integration.
// Use useSetuAA hook instead for new implementations.

import { useState, useEffect } from 'react';
import { useToast } from '@/hooks/use-toast';
import { useApp } from '@/contexts/AppContext';
import { supabase } from '@/integrations/supabase/client';

// Legacy interfaces - kept for compatibility
export interface EmailIntegration {
  id: string;
  user_id: string;
  provider: 'gmail' | 'outlook' | 'yahoo';
  email: string;
  access_token: string;
  refresh_token?: string;
  expires_at?: string;
  scope?: string;
  status: 'connected' | 'disconnected' | 'error';
  last_sync?: string;
  transactions_processed: number;
  accounts_discovered: number;
  created_at: string;
  updated_at: string;
}

export interface UnprocessedAccount {
  id: string;
  user_id: string;
  source_email_integration_id: string;
  discovered_account_name: string;
  bank_name?: string;
  account_type?: string;
  balance?: number;
  account_number_partial?: string;
  confidence_score?: number;
  needs_review: boolean;
  status: 'pending' | 'approved' | 'rejected';
  discovery_date: string;
  processed_date?: string;
  created_at: string;
}

export const useGmailOAuth = () => {
  const { user } = useApp();
  const { toast } = useToast();
  
  // DEPRECATED: Return empty data - functionality moved to Setu AA
  const [connectedEmails, setConnectedEmails] = useState<EmailIntegration[]>([]);
  const [unprocessedAccounts, setUnprocessedAccounts] = useState<UnprocessedAccount[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessingEmails, setIsProcessingEmails] = useState(false);

  // DEPRECATED: Functionality replaced with Setu Account Aggregator
  useEffect(() => {
    // Show deprecation notice
    console.warn('useGmailOAuth is deprecated. Use useSetuAA for Account Aggregator integration.');
  }, []);

  // Stub implementations for backward compatibility
  const connectGmail = () => {
    toast({
      title: "Feature Migrated",
      description: "Email sync has been replaced with secure Account Aggregator. Please use 'Connect Bank Accounts' instead.",
    });
  };

  const disconnectEmail = async (integrationId: string) => {
    toast({
      title: "Feature Deprecated",
      description: "Email integration has been replaced with Account Aggregator.",
    });
  };

  const syncEmails = async () => {
    toast({
      title: "Feature Migrated", 
      description: "Please use the 'Sync Data' button in Account Aggregator section instead.",
    });
  };

  const processAccount = async (accountId: string, action: 'approve' | 'reject') => {
    toast({
      title: "Feature Migrated",
      description: "Account processing now happens automatically through Account Aggregator.",
    });
  };

  const reprocessData = async () => {
    toast({
      title: "Feature Migrated",
      description: "Data reprocessing is now handled by Account Aggregator sync.",
    });
  };

  const resetSyncTime = async () => {
    toast({
      title: "Feature Migrated", 
      description: "Use Account Aggregator sync instead.",
    });
  };

  const addCreditReportAccounts = async (accounts: any[]) => {
    toast({
      title: "Feature Updated",
      description: "Credit report accounts are now added directly to your financial accounts.",
    });
    return false;
  };

  return {
    connectedEmails,
    unprocessedAccounts,
    isLoading,
    isProcessingEmails,
    connectGmail,
    disconnectEmail,
    syncEmails,
    reprocessData,
    resetSyncTime,
    processAccount,
    addCreditReportAccounts,
    getDiscoveredAccounts: async () => {
      if (!user) return [];
      return await gmailOAuthService.getDiscoveredAccounts(user.id);
    },
    refreshData: () => {
      loadEmailIntegrations();
      loadUnprocessedAccounts();
    }
  };
};