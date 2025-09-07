import { supabase } from '@/integrations/supabase/client';

// Setu AA API Configuration for Sandbox
export const SETU_CONFIG = {
  // Use Vite proxy to avoid CORS issues in development
  baseUrl: '/api/setu',
  originalBaseUrl: 'https://fiu-uat.setu.co',
  clientId: import.meta.env.VITE_SETU_CLIENT_ID || 'your-setu-client-id',
  clientSecret: import.meta.env.VITE_SETU_CLIENT_SECRET || 'your-setu-client-secret',
  redirectUri: `https://1ad5fd3ef66e.ngrok-free.app/setu/callback`,
  productId: import.meta.env.VITE_SETU_PRODUCT_ID || import.meta.env.VITE_SETU_FIU_ID || 'SETU-FIU-SANDBOX', // Your Product ID from Setu
  version: '2.0.0',
  // Sandbox specific configuration
  sandbox: true,
  consentDuration: 365, // days
  // Consistent date range for consent and data sessions
  dateRange: {
    from: '2024-08-01T00:00:00.000Z',
    to: '2025-08-10T23:59:59.000Z'
  }
};

export interface SetuConsentRequest {
  id: string;
  user_id: string;
  consent_handle: string;
  consent_id?: string;
  status: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'REJECTED';
  redirect_url: string;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface SetuAccount {
  id: string;
  user_id: string;
  consent_id: string;
  fip_id: string;
  account_id: string;
  account_type: string;
  account_sub_type: string;
  masked_account_number: string;
  account_name?: string;
  bank_name: string;
  ifsc?: string;
  branch?: string;
  current_balance?: number;
  available_balance?: number;
  currency: string;
  status: 'ACTIVE' | 'INACTIVE' | 'CLOSED';
  created_at: string;
  updated_at: string;
}

export interface SetuTransaction {
  id: string;
  user_id: string;
  account_id: string;
  transaction_id: string;
  amount: number;
  currency: string;
  transaction_type: 'DEBIT' | 'CREDIT';
  mode: string;
  description?: string;
  reference?: string;
  balance: number;
  transaction_timestamp: string;
  value_date?: string;
  category?: string;
  merchant?: string;
  created_at: string;
}

class SetuAccountAggregatorService {
  private accessToken: string | null = null;
  
  private async getAccessToken(): Promise<string> {
    if (this.accessToken) {
      return this.accessToken;
    }

    try {
      console.log('Getting access token from Setu auth service...');
      // Use the working auth endpoint
      const response = await fetch(`/api/auth/users/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'client': 'bridge',
        },
        body: JSON.stringify({
          clientID: SETU_CONFIG.clientId,
          grant_type: 'client_credentials',
          secret: SETU_CONFIG.clientSecret,
        }),
      });

      if (!response.ok) {
        const error = await response.text();
        console.error('Auth failed:', error);
        throw new Error(`Authentication failed: ${response.status} ${error}`);
      }

      const data = await response.json();
      this.accessToken = data.access_token;
      console.log('Successfully got access token from auth service');
      
      return this.accessToken;
    } catch (error) {
      console.error('Error getting access token:', error);
      throw new Error('Failed to authenticate with Setu API');
    }
  }

  private async getHeaders(includeAuth = false): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };

    if (includeAuth) {
      // Always try Bearer token authentication - get it from the working auth service
      const token = await this.getAccessToken();
      headers['Authorization'] = `Bearer ${token}`;
      headers['x-product-instance-id'] = SETU_CONFIG.productId;
    }

    return headers;
  }

  // Step 1: Initiate consent request
  async initiateConsent(userId: string, mobileNumber: string, purpose: string = 'View and access financial information'): Promise<{
    consentHandle: string;
    redirectUrl: string;
  }> {
    try {
      const consentRequest = {
        consentDuration: {
          unit: 'MONTH',
          value: '12'
        },
        vua: `${mobileNumber}@finvu`, // Virtual User Address using user's mobile number
        dataRange: SETU_CONFIG.dateRange,
        consentTypes: ['PROFILE', 'SUMMARY', 'TRANSACTIONS'],
        dataLife: {
          unit: 'MONTH',
          value: '0'
        }
      };

      console.log('Making request via Vite proxy to:', `${SETU_CONFIG.baseUrl}/v2/consents`);
      console.log('Product ID being used:', SETU_CONFIG.productId);
      console.log('Request body:', JSON.stringify(consentRequest, null, 2));

      // Use Vite proxy to avoid CORS issues
      const headers = await this.getHeaders(true);
      console.log('Request headers:', headers);
      
      const response = await fetch(`${SETU_CONFIG.baseUrl}/v2/consents`, {
        method: 'POST',
        headers,
        body: JSON.stringify(consentRequest),
      });

      console.log('Response status:', response.status);

      if (!response.ok) {
        const error = await response.text();
        console.error('API Error Response:', error);
        throw new Error(`Consent initiation failed: ${response.status} ${error}`);
      }

      const data = await response.json();
      const consentId = data.id;
      const redirectUrl = data.url || `${SETU_CONFIG.originalBaseUrl}/consent/webview/${consentId}?redirectUrl=${encodeURIComponent(SETU_CONFIG.redirectUri)}`;

      // Store consent request in database
      const { error: dbError } = await supabase
        .from('setu_consent_requests')
        .insert({
          user_id: userId,
          consent_handle: consentId,
          status: 'PENDING',
          redirect_url: redirectUrl,
          expires_at: new Date(Date.now() + 12 * 30 * 24 * 60 * 60 * 1000).toISOString(), // 12 months from now
        });

      if (dbError) {
        console.error('Error storing consent request:', dbError);
        throw new Error('Failed to store consent request');
      }

      return {
        consentHandle: consentId,
        redirectUrl,
      };
    } catch (error) {
      console.error('Error initiating consent:', error);
      throw new Error('Failed to initiate consent request');
    }
  }

  // Step 2: Process consent callback (no exchange needed, we get ID directly)
  async processConsentCallback(consentId: string, success: boolean = true): Promise<{
    consentId: string;
    status: string;
  }> {
    try {
      const status = success ? 'ACTIVE' : 'REJECTED';
      
      console.log(`Processing consent callback: ID=${consentId}, Status=${status}`);

      // First, check if we have a consent request with this ID
      const { data: existingConsent, error: selectError } = await supabase
        .from('setu_consent_requests')
        .select('*')
        .or(`consent_handle.eq.${consentId},consent_id.eq.${consentId}`)
        .single();

      if (selectError) {
        console.error('Error finding consent request:', selectError);
        console.log('No existing consent found, this might be a new consent approval');
      } else {
        console.log('Found existing consent:', existingConsent);
      }

      // Update consent request with consent ID and status
      const { data: updateData, error: updateError } = await supabase
        .from('setu_consent_requests')
        .update({
          consent_id: consentId,
          status: status,
          updated_at: new Date().toISOString(),
        })
        .eq('consent_handle', consentId)
        .select();

      console.log('Update result for consent_handle match:', { updateData, updateError });

      if (updateError || !updateData || updateData.length === 0) {
        console.log('No rows updated with consent_handle, trying with consent_id...');
        // Try updating by consent_id if consent_handle update failed
        const { data: updateData2, error: updateError2 } = await supabase
          .from('setu_consent_requests')
          .update({
            consent_id: consentId,
            status: status,
            updated_at: new Date().toISOString(),
          })
          .eq('consent_id', consentId)
          .select();
          
        console.log('Update result for consent_id match:', { updateData2, updateError2 });
        
        if (updateError2 || !updateData2 || updateData2.length === 0) {
          console.error('Failed to update any consent request');
          // This might be okay if the consent was created directly from the callback
        }
      }

      console.log(`✅ Consent callback processed successfully: ${consentId} -> ${status}`);
      
      return {
        consentId,
        status,
      };
    } catch (error) {
      console.error('❌ Error processing consent callback:', error);
      throw new Error('Failed to process consent callback');
    }
  }

  // Step 3: Fetch account details (create data session then fetch data)
  async fetchAccounts(consentId: string, userId: string): Promise<SetuAccount[]> {
    try {
      const headers = await this.getHeaders(true);
      console.log('fetchAccounts headers:', headers);
      console.log('fetchAccounts consentId:', consentId);
      
      // Step 1: Create data session
      const requestBody = {
        consentId,
        format: 'json',
        dataRange: SETU_CONFIG.dateRange,
      };
      
      console.log('Creating data session with body:', JSON.stringify(requestBody, null, 2));
      console.log('Using headers:', headers);
      
      const sessionResponse = await fetch(`${SETU_CONFIG.baseUrl}/v2/sessions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(requestBody),
      });

      if (!sessionResponse.ok) {
        const error = await sessionResponse.text();
        console.error('Data session creation failed. Status:', sessionResponse.status);
        console.error('Response headers:', Object.fromEntries(sessionResponse.headers.entries()));
        console.error('Response body:', error);
        throw new Error(`Data session creation failed: ${error}`);
      }

      const sessionData = await sessionResponse.json();
      const sessionId = sessionData.id;
      console.log('Created data session:', sessionId);

      // Step 2: Wait for data session and get final data
      const data = await this.waitForDataSession(sessionId);
      
      if (!data) {
        console.log('No data returned from session');
        return [];
      }

      console.log('Final session data status:', data.status);
      const accounts: SetuAccount[] = [];

      // Parse account data from Setu response (new structure)
      if (data.fips && Array.isArray(data.fips)) {
        for (const fip of data.fips) {
          if (fip.accounts && Array.isArray(fip.accounts)) {
            for (const account of fip.accounts) {
              // Only include accounts that are fully READY/COMPLETED with actual data
              if ((account.FIstatus === 'READY' || account.FIstatus === 'COMPLETED') && account.data && account.data.Account) {
                console.log(`Processing ready account: ${account.maskedAccNumber} (${account.FIstatus})`);
                
                const accData = account.data.Account;
                const accountType = this.mapAccountType(accData.type || 'SAVINGS');
                const currentBalance = parseFloat(accData.currentBalance) || 0;
                const availableBalance = parseFloat(accData.availableBalance) || currentBalance;
                const ifsc = accData.ifsc || '';
                const branch = accData.branch || '';
                const bankName = this.mapBankName(fip.fipID);
                
                // Generate a proper account name
                const accountName = accData.accountName || 
                                  accData.displayName || 
                                  `${bankName} ${accountType.toUpperCase()} Account ${account.maskedAccNumber.slice(-4)}`;
                
                const setuAccount: SetuAccount = {
                  id: `${fip.fipID}_${account.maskedAccNumber}`,
                  user_id: userId,
                  consent_id: consentId,
                  fip_id: fip.fipID,
                  account_id: account.maskedAccNumber,
                  account_type: accountType,
                  account_sub_type: accountType,
                  masked_account_number: account.maskedAccNumber,
                  account_name: accountName,
                  bank_name: bankName,
                  ifsc: ifsc,
                  branch: branch,
                  current_balance: currentBalance,
                  available_balance: availableBalance,
                  currency: 'INR',
                  status: 'ACTIVE',
                  created_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                };
                accounts.push(setuAccount);
              } else {
                console.log(`Skipping account ${account.maskedAccNumber}: status ${account.FIstatus} or no data available`);
              }
            }
          }
        }
      }
      
      console.log(`Parsed ${accounts.length} accounts from Setu response`);

      // Store accounts in database
      if (accounts.length > 0) {
        const { error: insertError } = await supabase
          .from('setu_accounts')
          .upsert(accounts, { onConflict: 'id' });

        if (insertError) {
          console.error('Error storing accounts:', insertError);
        }
      }

      return accounts;
    } catch (error) {
      console.error('Error fetching accounts:', error);
      throw new Error('Failed to fetch account details');
    }
  }

  // Step 4: Fetch transactions (create data session then fetch data)
  async fetchTransactions(consentId: string, userId: string, fromDate?: Date, toDate?: Date): Promise<SetuTransaction[]> {
    try {
      const from = fromDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const to = toDate || new Date();

      const headers = await this.getHeaders(true);
      console.log('fetchTransactions headers:', headers);
      console.log('fetchTransactions consentId:', consentId);

      // Step 1: Create data session
      const sessionResponse = await fetch(`${SETU_CONFIG.baseUrl}/v2/sessions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          consentId,
          format: 'json',
          dataRange: SETU_CONFIG.dateRange,
        }),
      });

      if (!sessionResponse.ok) {
        const error = await sessionResponse.text();
        throw new Error(`Transaction data session creation failed: ${error}`);
      }

      const sessionData = await sessionResponse.json();
      const sessionId = sessionData.id;
      console.log('Created transaction data session:', sessionId);

      // Step 2: Wait for session to be ready and fetch data
      await this.waitForDataSession(sessionId);
      
      const response = await fetch(`${SETU_CONFIG.baseUrl}/v2/sessions/${sessionId}`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Transaction fetch failed: ${error}`);
      }

      const data = await response.json();
      const transactions: SetuTransaction[] = [];

      // Parse transaction data from Setu response
      if (data.FI && Array.isArray(data.FI)) {
        for (const fi of data.FI) {
          if (fi.data && Array.isArray(fi.data)) {
            for (const account of fi.data) {
              if (account.Transactions && Array.isArray(account.Transactions.Transaction)) {
                for (const txn of account.Transactions.Transaction) {
                  const setuTransaction: SetuTransaction = {
                    id: `${fi.fipID}_${account.maskedAccNumber}_${txn.txnId}`,
                    user_id: userId,
                    account_id: `${fi.fipID}_${account.maskedAccNumber}`,
                    transaction_id: txn.txnId,
                    amount: Math.abs(parseFloat(txn.amount)),
                    currency: txn.currency || 'INR',
                    transaction_type: parseFloat(txn.amount) >= 0 ? 'CREDIT' : 'DEBIT',
                    mode: txn.mode || 'UNKNOWN',
                    description: txn.narration,
                    reference: txn.reference,
                    balance: parseFloat(txn.currentBalance),
                    transaction_timestamp: txn.transactionTimestamp,
                    value_date: txn.valueDate,
                    category: this.categorizeTransaction(txn.narration),
                    merchant: this.extractMerchant(txn.narration),
                    created_at: new Date().toISOString(),
                  };
                  transactions.push(setuTransaction);
                }
              }
            }
          }
        }
      }

      // Store transactions in database
      if (transactions.length > 0) {
        const { error: insertError } = await supabase
          .from('setu_transactions')
          .upsert(transactions, { onConflict: 'id' });

        if (insertError) {
          console.error('Error storing transactions:', insertError);
        }
      }

      return transactions;
    } catch (error) {
      console.error('Error fetching transactions:', error);
      throw new Error('Failed to fetch transaction details');
    }
  }

  // Get stored consent requests
  async getConsentRequests(userId: string): Promise<SetuConsentRequest[]> {
    try {
      const { data, error } = await supabase
        .from('setu_consent_requests')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) {
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Error fetching consent requests:', error);
      return [];
    }
  }

  // Get stored accounts
  async getAccounts(userId: string): Promise<SetuAccount[]> {
    try {
      const { data, error } = await supabase
        .from('setu_accounts')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) {
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Error fetching accounts:', error);
      return [];
    }
  }

  // Get stored transactions
  async getTransactions(userId: string, accountId?: string): Promise<SetuTransaction[]> {
    try {
      let query = supabase
        .from('setu_transactions')
        .select('*')
        .eq('user_id', userId);

      if (accountId) {
        query = query.eq('account_id', accountId);
      }

      const { data, error } = await query
        .order('transaction_timestamp', { ascending: false })
        .limit(1000);

      if (error) {
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Error fetching transactions:', error);
      return [];
    }
  }

  // Helper: Map bank FIP IDs to bank names
  private mapBankName(fipId: string): string {
    const bankMap: Record<string, string> = {
      'setu-fip-1': 'Setu Test Bank 1',
      'setu-fip-2': 'Setu Test Bank 2',
      'axis': 'Axis Bank',
      'icici': 'ICICI Bank',
      'hdfc': 'HDFC Bank',
      'sbi': 'State Bank of India',
    };
    
    return bankMap[fipId] || fipId;
  }

  // Helper: Map Setu account types to our system
  private mapAccountType(setuType: string): string {
    const typeMap: Record<string, string> = {
      'SAVINGS': 'savings',
      'CURRENT': 'checking',
      'CREDIT_CARD': 'credit_card',
      'TERM_DEPOSIT': 'investment',
      'RECURRING_DEPOSIT': 'investment',
      'LOAN': 'loan',
      'OVERDRAFT': 'loan',
    };

    return typeMap[setuType.toUpperCase()] || 'savings';
  }

  // Helper: Categorize transactions
  private categorizeTransaction(description?: string): string {
    if (!description) return 'other';
    
    const desc = description.toLowerCase();
    
    if (desc.includes('upi') || desc.includes('gpay') || desc.includes('paytm') || desc.includes('phonepe')) {
      return 'digital_payment';
    }
    if (desc.includes('atm') || desc.includes('cash withdrawal')) {
      return 'cash_withdrawal';
    }
    if (desc.includes('salary') || desc.includes('sal cr')) {
      return 'salary';
    }
    if (desc.includes('transfer') || desc.includes('neft') || desc.includes('rtgs') || desc.includes('imps')) {
      return 'transfer';
    }
    if (desc.includes('interest') || desc.includes('int cr')) {
      return 'interest';
    }
    if (desc.includes('charges') || desc.includes('fee') || desc.includes('penalty')) {
      return 'fees';
    }
    
    return 'other';
  }

  // Helper: Wait for data session and individual accounts to be ready
  private async waitForDataSession(sessionId: string, maxWaitTime: number = 120000): Promise<any> {
    const startTime = Date.now();
    const pollInterval = 5000; // 5 seconds - realistic for FIP processing
    let attempts = 0;
    const maxAttempts = Math.floor(maxWaitTime / pollInterval);
    
    while (Date.now() - startTime < maxWaitTime && attempts < maxAttempts) {
      try {
        attempts++;
        const headers = await this.getHeaders(true);
        const response = await fetch(`${SETU_CONFIG.baseUrl}/v2/sessions/${sessionId}`, {
          method: 'GET',
          headers,
        });
        
        if (response.ok) {
          const sessionData = await response.json();
          const status = sessionData.status;
          
          // Count account statuses
          let totalAccounts = 0;
          let pendingAccounts = 0;
          let readyAccounts = 0;
          
          if (sessionData.fips) {
            for (const fip of sessionData.fips) {
              if (fip.accounts) {
                for (const account of fip.accounts) {
                  if (account.maskedAccNumber !== 'FAILUREXXXXX') {
                    totalAccounts++;
                    if (account.FIstatus === 'PENDING') {
                      pendingAccounts++;
                    } else if (account.FIstatus === 'READY' || account.data) {
                      readyAccounts++;
                    }
                  }
                }
              }
            }
          }
          
          console.log(`Session ${status} (attempt ${attempts}/${maxAttempts}): ${readyAccounts} ready, ${pendingAccounts} pending, ${totalAccounts} total accounts`);
          
          if (status === 'COMPLETED') {
            return sessionData; // All processing complete
          }
          
          if (status === 'PARTIAL' && readyAccounts > 0) {
            return sessionData; // Some accounts are ready
          }
          
          if (status === 'FAILED') {
            throw new Error('Data session failed');
          }
          
          // Continue polling if we have PENDING accounts
          if (pendingAccounts > 0 && attempts < maxAttempts) {
            await new Promise(resolve => setTimeout(resolve, pollInterval));
            continue;
          }
          
          // If no more pending and we have some ready, return data
          if (readyAccounts > 0) {
            return sessionData;
          }
        }
        
        // Wait before next poll
        await new Promise(resolve => setTimeout(resolve, pollInterval));
      } catch (error) {
        console.error('Error polling data session:', error);
        await new Promise(resolve => setTimeout(resolve, pollInterval));
      }
    }
    
    // Return whatever data we have after timeout
    try {
      const headers = await this.getHeaders(true);
      const response = await fetch(`${SETU_CONFIG.baseUrl}/v2/sessions/${sessionId}`, {
        method: 'GET',
        headers,
      });
      if (response.ok) {
        const finalData = await response.json();
        console.log('Returning data after timeout - some accounts may still be pending');
        return finalData;
      }
    } catch (error) {
      console.error('Final data fetch failed:', error);
    }
    
    return null;
  }

  // Helper: Extract merchant information
  private extractMerchant(description?: string): string | undefined {
    if (!description) return undefined;
    
    // Simple merchant extraction - can be enhanced with better patterns
    const upiMatch = description.match(/UPI-([A-Z0-9]+)/i);
    if (upiMatch) {
      return upiMatch[1];
    }
    
    const merchantMatch = description.match(/TO\s+([A-Z\s]+)/i);
    if (merchantMatch) {
      return merchantMatch[1].trim();
    }
    
    return undefined;
  }

  // Clean up expired/inactive consents by checking with Setu API
  async cleanupExpiredConsents(userId: string): Promise<number> {
    try {
      console.log(`🧹 Cleaning up expired consents for user: ${userId}`);
      const consentRequests = await this.getConsentRequests(userId);
      const activeConsents = consentRequests.filter(consent => consent.status === 'ACTIVE');
      
      let cleanedCount = 0;
      for (const consent of activeConsents) {
        if (consent.consent_id) {
          const actualStatus = await this.checkConsentStatus(consent.consent_id);
          if (actualStatus !== 'ACTIVE') {
            console.log(`🗑️ Marking consent ${consent.consent_id} as ${actualStatus}`);
            
            await supabase
              .from('setu_consent_requests')
              .update({
                status: actualStatus,
                updated_at: new Date().toISOString(),
              })
              .eq('consent_id', consent.consent_id);
              
            cleanedCount++;
          }
        }
      }
      
      console.log(`✅ Cleaned up ${cleanedCount} expired consents`);
      return cleanedCount;
    } catch (error) {
      console.error('Error cleaning up expired consents:', error);
      return 0;
    }
  }

  // Sync all data (accounts + transactions) for active consents
  async syncAllData(userId: string): Promise<{
    accountsCount: number;
    transactionsCount: number;
    errors: string[];
  }> {
    try {
      console.log(`🔄 Starting sync for user: ${userId}`);
      
      // First clean up any expired consents
      const cleanedCount = await this.cleanupExpiredConsents(userId);
      if (cleanedCount > 0) {
        console.log(`🧹 Cleaned up ${cleanedCount} expired consents`);
      }
      
      const consentRequests = await this.getConsentRequests(userId);
      console.log(`📋 Found ${consentRequests.length} consent requests:`, consentRequests);
      
      const activeConsents = consentRequests.filter(consent => consent.status === 'ACTIVE');
      console.log(`✅ Found ${activeConsents.length} active consents:`, activeConsents);

      if (activeConsents.length === 0) {
        console.log('❌ No active consents found after cleanup');
        return {
          accountsCount: 0,
          transactionsCount: 0,
          errors: ['No active consents found. Your previous consents may have expired. Please create a new consent request.'],
        };
      }

      let totalAccounts = 0;
      let totalTransactions = 0;
      const errors: string[] = [];

      for (const consent of activeConsents) {
        try {
          console.log(`🏦 Syncing consent: ${consent.consent_id}`);
          
          // First check actual consent status with Setu API
          console.log(`🔍 Checking consent status with Setu API...`);
          const actualStatus = await this.checkConsentStatus(consent.consent_id!);
          console.log(`📊 Setu API consent status: ${actualStatus}`);
          
          if (actualStatus !== 'ACTIVE') {
            console.log(`⚠️ Consent ${consent.consent_id} is not ACTIVE on Setu side (status: ${actualStatus}), updating local database...`);
            
            // Update local database to match Setu's status
            const { error: updateError } = await supabase
              .from('setu_consent_requests')
              .update({
                status: actualStatus,
                updated_at: new Date().toISOString(),
              })
              .eq('consent_id', consent.consent_id);
              
            if (updateError) {
              console.error('Error updating consent status:', updateError);
            }
            
            errors.push(`Consent ${consent.consent_id} is ${actualStatus} on Setu's side, not ACTIVE`);
            continue;
          }
          
          // Fetch accounts
          console.log(`📊 Fetching accounts for consent: ${consent.consent_id}`);
          const accounts = await this.fetchAccounts(consent.consent_id!, userId);
          console.log(`✅ Fetched ${accounts.length} accounts`);
          totalAccounts += accounts.length;

          // Fetch transactions
          console.log(`💰 Fetching transactions for consent: ${consent.consent_id}`);
          const transactions = await this.fetchTransactions(consent.consent_id!, userId);
          console.log(`✅ Fetched ${transactions.length} transactions`);
          totalTransactions += transactions.length;

        } catch (error) {
          const errorMsg = `Error syncing consent ${consent.consent_id}: ${error instanceof Error ? error.message : 'Unknown error'}`;
          console.error(errorMsg);
          errors.push(errorMsg);
        }
      }

      return {
        accountsCount: totalAccounts,
        transactionsCount: totalTransactions,
        errors,
      };
    } catch (error) {
      console.error('Error in syncAllData:', error);
      return {
        accountsCount: 0,
        transactionsCount: 0,
        errors: [error instanceof Error ? error.message : 'Unknown error occurred'],
      };
    }
  }

  // Convert Setu accounts to financial accounts format - only READY accounts with complete data
  async convertToFinancialAccounts(userId: string): Promise<any[]> {
    try {
      const setuAccounts = await this.getAccounts(userId);
      const financialAccounts = [];

      for (const account of setuAccounts) {
        // Only include accounts that have proper names and are fully ready
        if (!account.account_name || 
            account.account_name.includes('undefined') || 
            !account.bank_name ||
            account.current_balance === undefined ||
            account.status !== 'ACTIVE') {
          console.log(`Skipping incomplete account: ${account.id} - Name: ${account.account_name}, Status: ${account.status}`);
          continue;
        }

        const financialAccount = {
          user_id: userId,
          name: account.account_name,
          type: account.account_type,
          bank_name: account.bank_name,
          balance: account.current_balance || 0,
          account_number_partial: account.masked_account_number,
          is_active: account.status === 'ACTIVE',
          data_source: 'setu_aa',
          external_id: account.id,
          metadata: {
            fip_id: account.fip_id,
            consent_id: account.consent_id,
            ifsc: account.ifsc,
            branch: account.branch,
            available_balance: account.available_balance,
            currency: account.currency,
          },
        };
        financialAccounts.push(financialAccount);
      }

      console.log(`Converted ${financialAccounts.length} ready accounts out of ${setuAccounts.length} total accounts`);
      return financialAccounts;
    } catch (error) {
      console.error('Error converting to financial accounts:', error);
      return [];
    }
  }

  // Check consent status with Setu API
  async checkConsentStatus(consentId: string): Promise<string> {
    try {
      const headers = await this.getHeaders(true);
      console.log('Checking consent status for:', consentId);
      
      const response = await fetch(`${SETU_CONFIG.baseUrl}/v2/consents/${consentId}`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        const error = await response.text();
        console.error('Consent status check failed:', {
          status: response.status,
          statusText: response.statusText,
          error: error,
          headers: Object.fromEntries(response.headers.entries())
        });
        
        // If consent not found or unauthorized, it's likely expired/revoked
        if (response.status === 404 || response.status === 401 || response.status === 403) {
          console.log('Consent appears to be expired/revoked based on HTTP status:', response.status);
          return 'EXPIRED';
        }
        
        throw new Error(`Failed to check consent status: ${response.status} ${error}`);
      }
      
      const result = await response.json();
      console.log('Consent status result:', result);
      console.log('Consent details - accountsLinked:', result.accountsLinked);
      console.log('Consent details - PAN:', result.PAN);
      console.log('Consent expiry:', result.detail?.consentExpiry);
      
      return result.status || 'UNKNOWN';
    } catch (error) {
      console.error('Error checking consent status:', error);
      // Assume expired if we can't check status
      return 'EXPIRED';
    }
  }

  // Revoke consent (or handle already inactive consents)
  async revokeConsent(consentId: string): Promise<boolean> {
    try {
      const headers = await this.getHeaders(true);
      console.log('Attempting to revoke consent:', consentId);
      
      // First check the actual consent status
      const actualStatus = await this.checkConsentStatus(consentId);
      console.log('Current consent status before revocation:', actualStatus);
      
      let finalStatus = 'REVOKED';
      
      if (actualStatus === 'ACTIVE' || actualStatus === 'PAUSED') {
        // Only try to revoke if consent is actually active/paused
        try {
          const response = await fetch(`${SETU_CONFIG.baseUrl}/v2/consents/${consentId}/revoke`, {
            method: 'POST',
            headers,
          });

          if (!response.ok) {
            const error = await response.text();
            console.error('Consent revocation failed:', error);
            
            // If revocation fails but consent shows as ACTIVE, there might be a Setu API issue
            // Let's just mark it as expired locally so user can create new consent
            console.log('⚠️ Revocation failed but consent shows ACTIVE. This might be a Setu API inconsistency. Marking as expired locally.');
            finalStatus = 'EXPIRED';
          } else {
            const result = await response.json();
            console.log('Consent revocation result:', result);
            finalStatus = 'REVOKED';
          }
        } catch (error) {
          console.error('Revocation request failed:', error);
          console.log('⚠️ Marking consent as expired due to revocation failure');
          finalStatus = 'EXPIRED';
        }
      } else {
        // Consent is already inactive (expired, rejected, etc.)
        console.log(`Consent is already ${actualStatus}, no need to revoke. Marking as inactive.`);
        finalStatus = actualStatus === 'EXPIRED' ? 'EXPIRED' : actualStatus;
      }

      // Update consent status in database
      const { error: updateError } = await supabase
        .from('setu_consent_requests')
        .update({
          status: finalStatus,
          updated_at: new Date().toISOString(),
        })
        .eq('consent_id', consentId);

      if (updateError) {
        console.error('Error updating consent status:', updateError);
      }

      // Deactivate associated accounts
      const { error: accountError } = await supabase
        .from('setu_accounts')
        .update({
          status: 'INACTIVE',
          updated_at: new Date().toISOString(),
        })
        .eq('consent_id', consentId);

      if (accountError) {
        console.error('Error deactivating accounts:', accountError);
      }

      return true;
    } catch (error) {
      console.error('Error revoking consent:', error);
      throw new Error('Failed to revoke consent');
    }
  }

  // Convert Setu transactions to transactions format  
  async convertToTransactions(userId: string): Promise<any[]> {
    try {
      const setuTransactions = await this.getTransactions(userId);
      const transactions = [];

      for (const txn of setuTransactions) {
        const transaction = {
          user_id: userId,
          amount: txn.amount,
          transaction_type: txn.transaction_type.toLowerCase() === 'credit' ? 'income' : 'expense',
          category: txn.category || 'other',
          description: txn.description || 'Account Aggregator Transaction',
          transaction_date: txn.transaction_timestamp,
          account_id: null, // Will be linked after account creation
          data_source: 'setu_aa',
          external_id: txn.id,
          metadata: {
            setu_account_id: txn.account_id,
            transaction_id: txn.transaction_id,
            mode: txn.mode,
            reference: txn.reference,
            balance: txn.balance,
            value_date: txn.value_date,
            merchant: txn.merchant,
            currency: txn.currency,
          },
        };
        transactions.push(transaction);
      }

      return transactions;
    } catch (error) {
      console.error('Error converting to transactions:', error);
      return [];
    }
  }
}

export const setuAccountAggregatorService = new SetuAccountAggregatorService();