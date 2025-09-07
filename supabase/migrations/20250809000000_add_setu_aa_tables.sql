-- Add Setu Account Aggregator tables

-- Table to store consent requests and their status
CREATE TABLE IF NOT EXISTS setu_consent_requests (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    consent_handle TEXT NOT NULL UNIQUE,
    consent_id TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACTIVE', 'EXPIRED', 'REVOKED', 'REJECTED')),
    redirect_url TEXT NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Table to store fetched accounts from Setu AA
CREATE TABLE IF NOT EXISTS setu_accounts (
    id TEXT PRIMARY KEY, -- Format: fipId_maskedAccNumber
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    consent_id TEXT NOT NULL,
    fip_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    account_type TEXT NOT NULL,
    account_sub_type TEXT,
    masked_account_number TEXT NOT NULL,
    account_name TEXT,
    bank_name TEXT NOT NULL,
    ifsc TEXT,
    branch TEXT,
    current_balance DECIMAL(15,2),
    available_balance DECIMAL(15,2),
    currency TEXT DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'CLOSED')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Table to store transactions from Setu AA
CREATE TABLE IF NOT EXISTS setu_transactions (
    id TEXT PRIMARY KEY, -- Format: fipId_maskedAccNumber_txnId
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL REFERENCES setu_accounts(id) ON DELETE CASCADE,
    transaction_id TEXT NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    currency TEXT DEFAULT 'INR',
    transaction_type TEXT NOT NULL CHECK (transaction_type IN ('DEBIT', 'CREDIT')),
    mode TEXT,
    description TEXT,
    reference TEXT,
    balance DECIMAL(15,2),
    transaction_timestamp TIMESTAMP WITH TIME ZONE NOT NULL,
    value_date TIMESTAMP WITH TIME ZONE,
    category TEXT,
    merchant TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add indexes for better performance
CREATE INDEX IF NOT EXISTS idx_setu_consent_requests_user_id ON setu_consent_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_setu_consent_requests_status ON setu_consent_requests(status);
CREATE INDEX IF NOT EXISTS idx_setu_consent_requests_consent_handle ON setu_consent_requests(consent_handle);

CREATE INDEX IF NOT EXISTS idx_setu_accounts_user_id ON setu_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_setu_accounts_consent_id ON setu_accounts(consent_id);
CREATE INDEX IF NOT EXISTS idx_setu_accounts_fip_id ON setu_accounts(fip_id);

CREATE INDEX IF NOT EXISTS idx_setu_transactions_user_id ON setu_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_setu_transactions_account_id ON setu_transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_setu_transactions_timestamp ON setu_transactions(transaction_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_setu_transactions_category ON setu_transactions(category);

-- Add RLS policies
ALTER TABLE setu_consent_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE setu_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE setu_transactions ENABLE ROW LEVEL SECURITY;

-- Consent requests policies
CREATE POLICY "Users can manage their own consent requests" ON setu_consent_requests
    FOR ALL USING (auth.uid() = user_id);

-- Accounts policies
CREATE POLICY "Users can view their own Setu accounts" ON setu_accounts
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own Setu accounts" ON setu_accounts
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own Setu accounts" ON setu_accounts
    FOR UPDATE USING (auth.uid() = user_id);

-- Transactions policies
CREATE POLICY "Users can view their own Setu transactions" ON setu_transactions
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own Setu transactions" ON setu_transactions
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Add updated_at trigger for consent requests
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_setu_consent_requests_updated_at
    BEFORE UPDATE ON setu_consent_requests
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_setu_accounts_updated_at
    BEFORE UPDATE ON setu_accounts
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Add a column to existing accounts table to track data source
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS data_source TEXT DEFAULT 'manual';
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS external_id TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS metadata JSONB;

-- Add index for external_id
CREATE INDEX IF NOT EXISTS idx_accounts_external_id ON accounts(external_id);
CREATE INDEX IF NOT EXISTS idx_accounts_data_source ON accounts(data_source);

-- Add similar columns to transactions table
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS data_source TEXT DEFAULT 'manual';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS external_id TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS metadata JSONB;

-- Add indexes
CREATE INDEX IF NOT EXISTS idx_transactions_external_id ON transactions(external_id);
CREATE INDEX IF NOT EXISTS idx_transactions_data_source ON transactions(data_source);