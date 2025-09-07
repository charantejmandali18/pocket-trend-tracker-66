import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  User, 
  Mail,
  Calendar,
  Shield,
  Users,
  Activity,
  BarChart3,
  Settings,
  LogOut,
  Copy,
  CheckCircle,
  AlertCircle,
  Crown,
  UserPlus,
  Database,
  Download,
  Trash2,
  Link,
  Unlink,
  Inbox,
  RefreshCw,
  AlertTriangle,
  Plus,
  X,
  Clock,
  Building
} from 'lucide-react';
import { useApp } from '@/contexts/AppContext';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { 
  getPersonalTransactions, 
  getGroupTransactions,
  clearAllStoredData,
  addFinancialAccount
} from '@/utils/storageService';
import {
  getUserMappings,
  getStoredGroups,
  getGroupMemberships,
  type UserMapping,
  type StoredGroup,
  type GroupMembership
} from '@/utils/dataStorage';
import { useSetuAA } from '@/hooks/useSetuAA';
import CreditReportUpload from '@/components/CreditReportUpload';
import { creditReportParser, type CreditReportAccount } from '@/services/creditReportParser';
import { supabase } from '@/integrations/supabase/client';

const Profile = () => {
  const { user, userGroups, isPersonalMode, currentGroup, deleteGroup } = useApp();
  const { toast } = useToast();
  
  // Safe date formatting helper
  const safeFormatDate = (date: string | null | undefined, formatStr: string, fallback: string = 'Unknown') => {
    if (!date) return fallback;
    try {
      const dateObj = new Date(date);
      if (isNaN(dateObj.getTime())) return fallback;
      return format(dateObj, formatStr);
    } catch (error) {
      console.error('Date formatting error:', error);
      return fallback;
    }
  };
  
  const [userMappings, setUserMappings] = useState<UserMapping[]>([]);
  const [groupMemberships, setGroupMemberships] = useState<GroupMembership[]>([]);
  const [mobileNumber, setMobileNumber] = useState('');
  const [showAddConnection, setShowAddConnection] = useState(false);
  const [stats, setStats] = useState({
    personalTransactions: 0,
    groupTransactions: 0,
    totalAmount: 0,
    groupsOwned: 0,
    groupsJoined: 0,
    parsedTransactions: 0,
    discoveredAccounts: 0,
    recentActivity: 0
  });

  // Setu Account Aggregator integration
  const {
    consentRequests,
    setuAccounts,
    setuTransactions,
    isLoading,
    isProcessing,
    initiateConsent,
    syncData,
    revokeConsent,
    getStats,
    hasActiveConsent,
    hasAccounts,
    hasTransactions
  } = useSetuAA();

  useEffect(() => {
    if (user) {
      fetchProfileData();
    }
  }, [user]);

  const fetchProfileData = async () => {
    if (!user) return;

    try {
      // Get user mappings (still from localStorage for now)
      const mappings = getUserMappings();
      setUserMappings(mappings);

      // Get group memberships (still from localStorage for now)
      const memberships = getGroupMemberships();
      const userMemberships = memberships.filter(m => m.user_id === user.id);
      setGroupMemberships(userMemberships);

      // Calculate stats using unified storage service (works with Supabase)
      const personalTxns = await getPersonalTransactions(user.id, user.email);
      const allGroupTxns = await Promise.all(
        userGroups.map(group => getGroupTransactions(group.id))
      ).then(results => results.flat());
      
      // Calculate net balance using actual account balances instead of transaction flows
      // Net Balance = Bank accounts + Savings + Checking + Wallets - Credit Card balances
      let netBalance = 0;
      try {
        // Get balances from main accounts table
        const { data: accounts, error: accountsError } = await supabase
          .from('accounts')
          .select('account_type, balance')
          .eq('user_id', user.id)
          .eq('is_active', true);
        
        if (!accountsError && accounts) {
          netBalance = accounts.reduce((sum, account) => {
            const balance = parseFloat(account.balance) || 0;
            // Add positive balances for asset accounts, subtract credit card balances (debt)
            if (['bank', 'savings', 'checking', 'wallet', 'cash', 'investment'].includes(account.account_type)) {
              return sum + balance;
            } else if (account.account_type === 'credit_card') {
              return sum - balance; // Credit card balance is debt, so subtract it
            }
            return sum; // For other account types like loans, don't include in net balance
          }, 0);
        }

        // Also include approved discovered accounts with known balances
        const { data: discoveredAccs, error: discoveredError } = await supabase
          .from('discovered_accounts')
          .select('account_type, current_balance')
          .eq('user_id', user.id)
          .eq('status', 'approved')
          .not('current_balance', 'is', null);
        
        if (!discoveredError && discoveredAccs) {
          const discoveredBalance = discoveredAccs.reduce((sum, account) => {
            const balance = parseFloat(account.current_balance) || 0;
            if (['bank', 'savings', 'checking', 'wallet', 'cash'].includes(account.account_type)) {
              return sum + balance;
            } else if (account.account_type === 'credit_card') {
              return sum - balance; // Credit card balance is debt
            }
            return sum;
          }, 0);
          netBalance += discoveredBalance;
        }
      } catch (error) {
        console.error('Error calculating net balance from accounts:', error);
        // Fallback to old transaction-based calculation if accounts query fails
        const personalAmount = personalTxns.reduce((sum, t) => {
          return sum + (t.transaction_type === 'income' ? t.amount : -t.amount);
        }, 0);
        
        const groupAmount = allGroupTxns.reduce((sum, t) => {
          return sum + (t.transaction_type === 'income' ? t.amount : -t.amount);
        }, 0);
        
        netBalance = personalAmount + groupAmount;
      }

      const groupsOwned = userGroups.filter(g => g.owner_id === user.id).length;
      const groupsJoined = userGroups.filter(g => g.owner_id !== user.id).length;

      // Get Setu AA statistics
      const setuStats = getStats();

      // Get additional activity data from Supabase
      let parsedTransactions = setuStats.totalTransactions;
      let discoveredAccounts = setuStats.totalAccounts;
      let recentActivity = setuStats.recentTransactions;

      try {
        // Get parsed transactions count
        const { data: parsedTx, error: txError } = await supabase
          .from('parsed_transactions')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id);
        
        if (!txError) {
          parsedTransactions = parsedTx || 0;
        }

        // Get discovered accounts count
        const { data: discoveredAcc, error: accError } = await supabase
          .from('discovered_accounts')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id);
        
        if (!accError) {
          discoveredAccounts = discoveredAcc || 0;
        }

        // Recent activity: transactions + parsed transactions from last 7 days
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
        
        const { data: recentParsed, error: recentError } = await supabase
          .from('parsed_transactions')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .gte('created_at', sevenDaysAgo.toISOString());
        
        if (!recentError) {
          recentActivity = (recentParsed || 0) + personalTxns.filter(t => {
            const txDate = new Date(t.transaction_date || t.created_at || 0);
            return txDate >= sevenDaysAgo;
          }).length;
        }

      } catch (error) {
        console.error('Error fetching activity data:', error);
      }

      setStats({
        personalTransactions: personalTxns.length,
        groupTransactions: allGroupTxns.length,
        totalAmount: netBalance,
        groupsOwned,
        groupsJoined,
        parsedTransactions,
        discoveredAccounts,
        recentActivity
      });
    } catch (error) {
      console.error('Error fetching profile data:', error);
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast({
      title: "Copied!",
      description: `${label} copied to clipboard`,
    });
  };

  const handleDeleteGroup = async (group: any) => {
    if (window.confirm(`Are you sure you want to delete the group "${group.name}"? This action cannot be undone and will affect all group members.`)) {
      await deleteGroup(group.id);
    }
  };

  const exportData = async () => {
    try {
      const personalTxns = await getPersonalTransactions(user.id, user.email);
      const allGroupTxns = await Promise.all(
        userGroups.map(group => getGroupTransactions(group.id))
      ).then(results => results.flat());
    
      const data = {
        user: {
          id: user.id,
          email: user.email,
          exportDate: new Date().toISOString()
        },
        personalTransactions: personalTxns,
        groupTransactions: allGroupTxns,
        groups: userGroups,
        userMappings: userMappings,
        stats: stats
      };

      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `pocket-tracker-export-${format(new Date(), 'yyyy-MM-dd')}.json`;
      link.click();
      window.URL.revokeObjectURL(url);

      toast({
        title: "Success",
        description: "Data exported successfully",
      });
    } catch (error) {
      console.error('Error exporting data:', error);
      toast({
        title: "Error",
        description: "Failed to export data",
        variant: "destructive",
      });
    }
  };

  const clearAllData = async () => {
    if (window.confirm('Are you sure you want to clear all data? This action cannot be undone.')) {
      try {
        await clearAllStoredData();
        toast({
          title: "Data Cleared",
          description: "All stored data has been cleared",
          variant: "destructive",
        });
        // Reload page to reset state
        window.location.reload();
      } catch (error) {
        console.error('Error clearing data:', error);
        toast({
          title: "Error",
          description: "Failed to clear all data",
          variant: "destructive",
        });
      }
    }
  };

  // Account Aggregator functions
  const connectBankAccounts = async () => {
    if (!mobileNumber) {
      toast({
        title: "Mobile Number Required",
        description: "Please enter your mobile number to connect bank accounts",
        variant: "destructive",
      });
      return;
    }

    try {
      const result = await initiateConsent(mobileNumber, 'Access financial data for expense tracking and financial management');
      if (result) {
        toast({
          title: "Consent Request Initiated",
          description: "Please approve access to your bank accounts in the new window",
        });
      }
    } catch (error) {
      console.error('Error connecting bank accounts:', error);
      toast({
        title: "Error",
        description: "Failed to initiate bank account connection",
        variant: "destructive",
      });
    }
  };

  const syncBankData = async () => {
    try {
      await syncData();
    } catch (error) {
      console.error('Error syncing bank data:', error);
      toast({
        title: "Error",
        description: "Failed to sync bank account data",
        variant: "destructive",
      });
    }
  };

  // Handle credit report account extraction
  const handleCreditReportAccounts = async (accounts: CreditReportAccount[]) => {
    if (!user) return;

    try {
      // Convert credit report accounts to financial accounts directly
      let accountsCreated = 0;
      
      for (const account of accounts) {
        try {
          const result = await addFinancialAccount(
            user.id,
            `${account.bankName} ${account.accountNumber.slice(-4)}`,
            account.accountType,
            account.balance,
            {
              bank_name: account.bankName,
              credit_limit: account.creditLimit,
              account_number_partial: account.accountNumber.slice(-4),
              data_source: 'credit_report',
              metadata: {
                open_date: account.openDate,
                confidence_score: account.confidenceScore,
                raw_data: account.rawText
              }
            }
          );
          
          if (result) {
            accountsCreated++;
          }
        } catch (error) {
          console.error(`Error creating account for ${account.bankName}:`, error);
        }
      }

      toast({
        title: "Credit Report Processed",
        description: `Created ${accountsCreated} accounts from credit report`,
      });

      // Refresh the profile data
      await fetchProfileData();
      
    } catch (error) {
      console.error('Error handling credit report accounts:', error);
      toast({
        title: "Error",
        description: "Failed to process credit report accounts",
        variant: "destructive",
      });
    }
  };


  if (!user) {
    return (
      <div className="space-y-6">
        <div className="text-center py-8">Please log in to view your profile.</div>
      </div>
    );
  }

  const userInitials = user.email?.slice(0, 2).toUpperCase() || 'U';
  const memberSince = new Date(user.created_at || Date.now());

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            Profile
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            Manage your account and view your activity
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Profile Card */}
        <Card className="lg:col-span-1">
          <CardHeader className="text-center">
            <div className="flex justify-center mb-4">
              <div className="w-20 h-20 bg-gradient-to-br from-blue-400 to-purple-500 rounded-full flex items-center justify-center">
                <span className="text-2xl font-bold text-white">{userInitials}</span>
              </div>
            </div>
            <CardTitle className="text-xl">{user.email}</CardTitle>
            <p className="text-sm text-gray-500">
              Member since {format(memberSince, 'MMM yyyy')}
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center space-x-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
              <Mail className="h-5 w-5 text-gray-500" />
              <div className="flex-1">
                <div className="text-sm font-medium">Email</div>
                <div className="text-xs text-gray-500">{user.email}</div>
              </div>
              <Button 
                size="sm" 
                variant="ghost"
                onClick={() => copyToClipboard(user.email, 'Email')}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex items-center space-x-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
              <Shield className="h-5 w-5 text-gray-500" />
              <div className="flex-1">
                <div className="text-sm font-medium">User ID</div>
                <div className="text-xs text-gray-500 font-mono">{user.id.slice(0, 12)}...</div>
              </div>
              <Button 
                size="sm" 
                variant="ghost"
                onClick={() => copyToClipboard(user.id, 'User ID')}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex items-center space-x-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
              <Activity className="h-5 w-5 text-gray-500" />
              <div className="flex-1">
                <div className="text-sm font-medium">Current Mode</div>
                <div className="text-xs text-gray-500">
                  {isPersonalMode ? 'Personal' : `Group: ${currentGroup?.name}`}
                </div>
              </div>
              <Badge variant={isPersonalMode ? 'outline' : 'default'}>
                {isPersonalMode ? 'Personal' : 'Group'}
              </Badge>
            </div>
          </CardContent>
        </Card>

        {/* Stats & Activity */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center">
              <BarChart3 className="h-5 w-5 mr-2" />
              Activity Summary
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div className="text-center p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                <div className="text-2xl font-bold text-blue-600">{stats.personalTransactions}</div>
                <div className="text-xs text-blue-600">Personal Transactions</div>
              </div>
              <div className="text-center p-4 bg-green-50 dark:bg-green-900/20 rounded-lg">
                <div className="text-2xl font-bold text-green-600">{stats.groupTransactions}</div>
                <div className="text-xs text-green-600">Group Transactions</div>
              </div>
              <div className="text-center p-4 bg-purple-50 dark:bg-purple-900/20 rounded-lg">
                <div className={`text-2xl font-bold ${stats.totalAmount >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  ₹{stats.totalAmount.toLocaleString()}
                </div>
                <div className="text-xs text-purple-600">Net Balance</div>
              </div>
              <div className="text-center p-4 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg">
                <div className="text-2xl font-bold text-yellow-600">{stats.groupsOwned}</div>
                <div className="text-xs text-yellow-600">Groups Owned</div>
              </div>
              <div className="text-center p-4 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg">
                <div className="text-2xl font-bold text-indigo-600">{stats.groupsJoined}</div>
                <div className="text-xs text-indigo-600">Groups Joined</div>
              </div>
              <div className="text-center p-4 bg-orange-50 dark:bg-orange-900/20 rounded-lg">
                <div className="text-2xl font-bold text-orange-600">{stats.parsedTransactions}</div>
                <div className="text-xs text-orange-600">AA Transactions</div>
              </div>
              <div className="text-center p-4 bg-teal-50 dark:bg-teal-900/20 rounded-lg">
                <div className="text-2xl font-bold text-teal-600">{stats.discoveredAccounts}</div>
                <div className="text-xs text-teal-600">Connected Accounts</div>
              </div>
              <div className="text-center p-4 bg-rose-50 dark:bg-rose-900/20 rounded-lg">
                <div className="text-2xl font-bold text-rose-600">{stats.recentActivity}</div>
                <div className="text-xs text-rose-600">Recent Activity (7d)</div>
              </div>
              <div className="text-center p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
                <div className="text-2xl font-bold text-gray-600">{consentRequests.length}</div>
                <div className="text-xs text-gray-600">Consent Requests</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="account-aggregator" className="space-y-4">
        <TabsList>
          <TabsTrigger value="account-aggregator">Bank Accounts</TabsTrigger>
          <TabsTrigger value="setu-data">AA Data</TabsTrigger>
          <TabsTrigger value="credit-report">Import Credit Report</TabsTrigger>
          <TabsTrigger value="groups">My Groups</TabsTrigger>
          <TabsTrigger value="data">Data Management</TabsTrigger>
        </TabsList>

        <TabsContent value="account-aggregator" className="space-y-4">
          <div className="grid grid-cols-1 gap-6">
            {/* Account Aggregator Status */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Shield className="h-5 w-5 mr-2" />
                  Account Aggregator Status
                </CardTitle>
                <p className="text-sm text-gray-500">
                  Secure, RBI-regulated access to your financial data
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <Alert>
                  <Shield className="h-4 w-4" />
                  <AlertDescription>
                    Account Aggregator framework ensures secure access to your financial data with your explicit consent. Data is fetched directly from banks with end-to-end encryption.
                  </AlertDescription>
                </Alert>

                {/* Connection Summary */}
                {hasActiveConsent ? (
                  <div className="p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg">
                    <div className="flex items-center space-x-3 mb-3">
                      <CheckCircle className="h-5 w-5 text-green-600" />
                      <div>
                        <div className="font-medium text-green-800 dark:text-green-200">
                          Account Aggregator Connected
                        </div>
                        <div className="text-sm text-green-600 dark:text-green-300">
                          {getStats().totalAccounts} accounts connected, {getStats().totalTransactions} transactions synced
                        </div>
                      </div>
                    </div>
                    
                    <div className="grid grid-cols-3 gap-4 text-sm">
                      <div>
                        <div className="text-green-600">Active Consents</div>
                        <div className="font-medium text-green-800">{getStats().activeConsents}</div>
                      </div>
                      <div>
                        <div className="text-green-600">Total Accounts</div>
                        <div className="font-medium text-green-800">{getStats().totalAccounts}</div>
                      </div>
                      <div>
                        <div className="text-green-600">Recent Activity</div>
                        <div className="font-medium text-green-800">{getStats().recentTransactions}</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-6 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-lg">
                    <Shield className="h-12 w-12 mx-auto mb-3 text-gray-400" />
                    <h3 className="font-medium text-gray-900 dark:text-gray-100 mb-1">
                      No Account Aggregator Connections
                    </h3>
                    <p className="text-gray-500 text-sm mb-4">
                      Connect your bank accounts securely through RBI-regulated Account Aggregator framework
                    </p>
                  </div>
                )}

                {/* Manual Sync Button */}
                <div className="pt-4 border-t">
                  <Button
                    onClick={syncData}
                    disabled={isProcessing}
                    variant="outline"
                    className="w-full mb-4"
                  >
                    <RefreshCw className={`h-4 w-4 mr-2 ${isProcessing ? 'animate-spin' : ''}`} />
                    {isProcessing ? 'Syncing...' : 'Sync Bank Data'}
                  </Button>
                  <p className="text-xs text-gray-500 mb-4">
                    Use this if you've already given consent but don't see your accounts
                  </p>
                </div>

                {/* Account Aggregator Management */}
                <div className="pt-4 border-t space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-medium">Account Aggregator Connections</h4>
                    {!showAddConnection ? (
                      <Button
                        onClick={() => setShowAddConnection(true)}
                        disabled={isProcessing}
                        variant="outline"
                        size="sm"
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Connection
                      </Button>
                    ) : (
                      <Button
                        onClick={() => {
                          setShowAddConnection(false);
                          setMobileNumber('');
                        }}
                        variant="ghost"
                        size="sm"
                      >
                        <X className="h-4 w-4 mr-2" />
                        Cancel
                      </Button>
                    )}
                  </div>

                  {/* Add Connection Form */}
                  {showAddConnection && (
                    <div className="p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg space-y-4">
                      <h5 className="font-medium text-blue-900 dark:text-blue-100">Add New Account Aggregator Connection</h5>
                      <div>
                        <Label htmlFor="mobile-new">Mobile Number</Label>
                        <Input
                          id="mobile-new"
                          type="tel"
                          placeholder="Enter your mobile number (e.g., 9999999999)"
                          value={mobileNumber}
                          onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          className="mt-1"
                        />
                        <p className="text-xs text-gray-500 mt-1">This will be used as your Virtual User Address (VUA)</p>
                      </div>
                      
                      <div className="flex gap-2">
                        <Button 
                          onClick={async () => {
                            if (!mobileNumber || mobileNumber.length !== 10) {
                              toast({
                                title: "Invalid Mobile Number",
                                description: "Please enter a valid 10-digit mobile number",
                                variant: "destructive",
                              });
                              return;
                            }
                            await connectBankAccounts();
                            setShowAddConnection(false);
                            setMobileNumber('');
                          }} 
                          disabled={isProcessing || !mobileNumber || mobileNumber.length !== 10}
                          className="flex-1"
                        >
                          <Shield className="h-4 w-4 mr-2" />
                          {isProcessing ? 'Connecting...' : 'Connect Bank Accounts'}
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* First Time Connection */}
                  {!hasActiveConsent && !showAddConnection && (consentRequests?.filter(c => c.status === 'ACTIVE').length === 0) && (
                    <div className="text-center py-4">
                      <Button 
                        onClick={() => setShowAddConnection(true)}
                        className="bg-blue-600 hover:bg-blue-700"
                        size="lg"
                      >
                        <Shield className="h-4 w-4 mr-2" />
                        Connect Your First Bank Account
                      </Button>
                      <p className="text-xs text-gray-500 mt-2">
                        Secure, RBI-regulated access to your financial data
                      </p>
                    </div>
                  )}

                  {/* List of active consents only */}
                  {consentRequests && consentRequests.filter(consent => consent.status === 'ACTIVE').length > 0 ? (
                    <div className="space-y-3">
                      {consentRequests.filter(consent => consent.status === 'ACTIVE').map((consent) => (
                        <div key={consent.id} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                          <div className="flex-1">
                            <div className="flex items-center space-x-2">
                              <div className="w-2 h-2 rounded-full bg-green-500" />
                              <span className="font-medium">
                                AA Connection {consent.consent_id?.slice(0, 8)}...
                              </span>
                              <span className="text-xs px-2 py-1 rounded bg-green-100 text-green-800">
                                ACTIVE
                              </span>
                            </div>
                            <div className="text-sm text-gray-500 mt-1">
                              Created: {new Date(consent.created_at).toLocaleDateString()}
                              {consent.expires_at && (
                                <span> • Expires: {new Date(consent.expires_at).toLocaleDateString()}</span>
                              )}
                            </div>
                            {/* Show associated accounts count */}
                            {setuAccounts && (
                              <div className="text-sm text-gray-500 mt-1">
                                {setuAccounts.filter(acc => acc.consent_id === consent.consent_id).length} accounts connected
                              </div>
                            )}
                          </div>
                          
                          <Button
                            onClick={async () => {
                              if (window.confirm('Are you sure you want to revoke this consent? This will disconnect all associated bank accounts.')) {
                                await revokeConsent(consent.consent_id!);
                              }
                            }}
                            disabled={isProcessing}
                            variant="outline"
                            size="sm"
                            className="text-red-600 hover:text-red-700 hover:bg-red-50"
                          >
                            <X className="h-4 w-4 mr-1" />
                            Revoke
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-6 text-gray-500">
                      <Shield className="h-8 w-8 mx-auto mb-2 opacity-50" />
                      <p>No Account Aggregator connections yet</p>
                      <p className="text-sm">Connect your first bank account to get started</p>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t">
                  <h4 className="font-medium mb-2">What we can access:</h4>
                  <ul className="text-sm text-gray-600 space-y-1">
                    <li>• Savings and current account balances</li>
                    <li>• Credit card statements and balances</li>
                    <li>• Transaction history and details</li>
                    <li>• Fixed deposits and investments</li>
                    <li>• Loan account information</li>
                  </ul>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="setu-data" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Consent Requests */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Shield className="h-5 w-5 mr-2" />
                  Consent Requests ({consentRequests.length})
                </CardTitle>
                <p className="text-sm text-gray-500">
                  Manage your account aggregator consent requests
                </p>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {consentRequests.length > 0 ? (
                    consentRequests.map((consent) => (
                      <div key={consent.id} className="p-4 border rounded-lg">
                        <div className="flex items-center justify-between mb-3">
                          <div>
                            <div className="font-medium">Consent Request</div>
                            <div className="text-sm text-gray-500">
                              Created {safeFormatDate(consent.created_at, 'MMM dd, yyyy HH:mm')}
                            </div>
                          </div>
                          <Badge variant={
                            consent.status === 'ACTIVE' ? 'default' : 
                            consent.status === 'PENDING' ? 'secondary' :
                            consent.status === 'EXPIRED' ? 'destructive' : 'outline'
                          }>
                            {consent.status}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-2 gap-4 mb-4 text-sm">
                          <div>
                            <div className="text-gray-500">Consent ID</div>
                            <div className="font-medium font-mono">
                              {consent.consent_id ? `${consent.consent_id.slice(0, 12)}...` : 'Pending'}
                            </div>
                          </div>
                          <div>
                            <div className="text-gray-500">Expires</div>
                            <div className="font-medium">
                              {safeFormatDate(consent.expires_at, 'MMM dd, yyyy')}
                            </div>
                          </div>
                        </div>

                        {consent.status === 'PENDING' && (
                          <Alert>
                            <AlertCircle className="h-4 w-4" />
                            <AlertDescription>
                              This consent request is pending approval. Please complete the consent process.
                            </AlertDescription>
                          </Alert>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="text-center text-gray-500 py-8">
                      <Shield className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                      <p className="text-lg font-medium">No consent requests</p>
                      <p className="text-sm">Connect your bank accounts to see consent requests</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Recent Transactions */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Activity className="h-5 w-5 mr-2" />
                  Recent Transactions ({setuTransactions.slice(0, 5).length})
                </CardTitle>
                <p className="text-sm text-gray-500">
                  Latest transactions from your connected accounts
                </p>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {hasTransactions ? (
                    setuTransactions.slice(0, 5).map((txn) => (
                      <div key={txn.id} className="p-3 border rounded-lg">
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center space-x-2">
                            <div className={`w-2 h-2 rounded-full ${
                              txn.transaction_type === 'CREDIT' ? 'bg-green-500' : 'bg-red-500'
                            }`} />
                            <span className="text-sm font-medium">
                              {txn.description || 'Transaction'}
                            </span>
                          </div>
                          <div className={`text-sm font-medium ${
                            txn.transaction_type === 'CREDIT' ? 'text-green-600' : 'text-red-600'
                          }`}>
                            {txn.transaction_type === 'CREDIT' ? '+' : '-'}₹{txn.amount.toLocaleString()}
                          </div>
                        </div>
                        <div className="flex justify-between text-xs text-gray-500">
                          <span>{safeFormatDate(txn.transaction_timestamp, 'MMM dd, HH:mm')}</span>
                          <span className="font-mono">****{txn.account_id.slice(-4)}</span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center text-gray-500 py-8">
                      <Activity className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                      <p className="text-lg font-medium">No transactions</p>
                      <p className="text-sm">Sync your accounts to see transaction history</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="credit-report" className="space-y-4">
          <CreditReportUpload 
            onAccountsExtracted={handleCreditReportAccounts}
            isUploading={isLoading}
          />
        </TabsContent>

        <TabsContent value="groups" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Your Groups ({userGroups.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {userGroups.length > 0 ? (
                  userGroups.map((group) => {
                    const membership = groupMemberships.find(m => m.group_id === group.id);
                    const isOwner = group.owner_id === user.id;
                    
                    return (
                      <div key={group.id} className="flex items-center justify-between p-4 border rounded-lg">
                        <div className="flex items-center space-x-3">
                          <div className="w-10 h-10 bg-gradient-to-br from-green-400 to-blue-500 rounded-full flex items-center justify-center">
                            {isOwner ? (
                              <Crown className="h-5 w-5 text-white" />
                            ) : (
                              <Users className="h-5 w-5 text-white" />
                            )}
                          </div>
                          <div>
                            <div className="font-medium">{group.name}</div>
                            <div className="text-sm text-gray-500">
                              {group.description || 'No description'}
                            </div>
                            <div className="text-xs text-gray-400">
                              Created {safeFormatDate(group.created_at, 'MMM dd, yyyy')}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center space-x-3">
                          <Badge variant={isOwner ? 'default' : 'secondary'}>
                            {isOwner ? 'Owner' : 'Member'}
                          </Badge>
                          <div className="text-right">
                            <div className="text-sm font-medium">Code: {group.group_code}</div>
                            <div className="flex items-center gap-1">
                              <Button 
                                size="sm" 
                                variant="ghost"
                                onClick={() => copyToClipboard(group.group_code, 'Group Code')}
                              >
                                <Copy className="h-4 w-4" />
                              </Button>
                              {isOwner && (
                                <Button 
                                  size="sm" 
                                  variant="ghost"
                                  className="text-red-600 hover:text-red-700"
                                  onClick={() => handleDeleteGroup(group)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="text-center text-gray-500 py-8">
                    <Users className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                    <p className="text-lg font-medium">No groups yet</p>
                    <p className="text-sm">Create or join a group to start collaborating</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>


        <TabsContent value="data" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Database className="h-5 w-5 mr-2" />
                Data Management
              </CardTitle>
              <p className="text-sm text-gray-500">
                Export your data or clear all stored information
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  All data is stored locally in your browser. Export regularly to avoid data loss.
                </AlertDescription>
              </Alert>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Button onClick={exportData} className="h-20 flex flex-col space-y-2">
                  <Download className="h-6 w-6" />
                  <span>Export All Data</span>
                  <span className="text-xs opacity-75">Download JSON backup</span>
                </Button>

                <Button 
                  variant="destructive" 
                  onClick={clearAllData}
                  className="h-20 flex flex-col space-y-2"
                >
                  <Trash2 className="h-6 w-6" />
                  <span>Clear All Data</span>
                  <span className="text-xs opacity-75">Cannot be undone</span>
                </Button>
              </div>

              <div className="pt-4 border-t">
                <h4 className="font-medium mb-2">Storage Information</h4>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="text-gray-500">Personal Transactions:</span>
                    <span className="ml-2 font-medium">{stats.personalTransactions}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">Group Transactions:</span>
                    <span className="ml-2 font-medium">{stats.groupTransactions}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">Groups:</span>
                    <span className="ml-2 font-medium">{userGroups.length}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">AA Accounts:</span>
                    <span className="ml-2 font-medium">{setuAccounts.length}</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default Profile;