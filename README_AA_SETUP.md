# Setu Account Aggregator Integration Setup

This document provides step-by-step instructions for setting up and running the Setu Account Aggregator (AA) integration in sandbox mode.

## Overview

The application has been migrated from Gmail email scraping to Setu Account Aggregator API for fetching financial data. This provides:

- **RBI-regulated access** to bank accounts, credit cards, loans, and investments
- **Secure consent-based data fetching** directly from financial institutions
- **Real-time account balances** and transaction history
- **Comprehensive coverage** of all major banks and financial institutions in India

## Prerequisites

1. **Setu Account Aggregator Sandbox Access**
   - Sign up at [Setu Dashboard](https://bridge.setu.co)
   - Get approved for Account Aggregator sandbox access
   - Obtain sandbox credentials (Client ID, Client Secret, FIU ID)

2. **Development Environment**
   - Node.js 16+ and npm/yarn
   - Supabase project with admin access
   - Local development server

## Setup Instructions

### 1. Get Setu Sandbox Credentials

1. Visit [Setu Dashboard](https://bridge.setu.co)
2. Sign up and create a new project
3. Navigate to Account Aggregator section
4. Request sandbox access (usually approved within 24 hours)
5. Once approved, get the following from your dashboard:
   - **Client ID**: Your unique client identifier
   - **Client Secret**: Secret key for API authentication
   - **FIU ID**: Your Financial Information User identifier

### 2. Environment Configuration

1. Copy the environment template:
   ```bash
   cp .env.example .env
   ```

2. Fill in your Setu credentials in `.env`:
   ```env
   # Setu Account Aggregator Configuration
   VITE_SETU_CLIENT_ID=your_setu_client_id_here
   VITE_SETU_CLIENT_SECRET=your_setu_client_secret_here
   VITE_SETU_FIU_ID=your_fiu_id_here
   ```

3. Ensure your Supabase credentials are also configured:
   ```env
   VITE_SUPABASE_URL=your_supabase_project_url
   VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
   ```

### 3. Database Migration

Apply the Setu AA database schema:

```bash
# If using Supabase CLI locally
supabase db push

# Or manually run the migration in Supabase dashboard
# Execute: supabase/migrations/20250809000000_add_setu_aa_tables.sql
```

The migration adds:
- `setu_consent_requests` - Tracks user consent requests
- `setu_accounts` - Stores fetched account information
- `setu_transactions` - Stores transaction data
- Enhanced `accounts` and `transactions` tables with AA integration

### 4. Redirect URI Configuration

1. In your Setu Dashboard, configure the redirect URI:
   - **Development**: `http://localhost:5173/setu/callback`
   - **Production**: `https://yourdomain.com/setu/callback`

2. The callback URL pattern is: `{YOUR_DOMAIN}/setu/callback`

### 5. Start Development Server

```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

## Usage Flow

### 1. Consent Initiation

1. Navigate to **Profile → Bank Accounts** tab
2. Click **"Connect Bank Accounts"** button
3. System initiates consent request with Setu AA
4. User is redirected to Setu's consent management interface

### 2. Bank Account Selection

1. User selects their bank from supported institutions
2. Enters bank credentials (handled securely by bank's own system)
3. Chooses accounts to share (savings, current, credit cards, loans)
4. Grants consent for data access

### 3. Data Fetching

1. User approves consent and is redirected back to the app
2. System automatically exchanges consent for account access
3. Fetches account balances and transaction history
4. Integrates data with existing financial accounts system

### 4. Ongoing Sync

1. Use **"Sync Data"** button to fetch latest information
2. Data is automatically categorized and processed
3. Transactions appear in the main transactions list
4. Account balances update the financial dashboard

## Sandbox Testing

### Supported Banks (Sandbox)

Setu sandbox supports test accounts for major banks:
- State Bank of India (SBI)
- HDFC Bank
- ICICI Bank
- Axis Bank
- Kotak Mahindra Bank
- IDFC FIRST Bank

### Test Credentials

Setu provides test banking credentials for sandbox testing:
- **Username**: test@setu
- **Password**: test@123
- **OTP**: 123456

### Test Data

Sandbox returns realistic but static test data:
- Sample account balances
- Mock transaction history
- Dummy account numbers and bank details

## API Endpoints

### Key Integration Points

1. **Consent Management**
   - `POST /consent` - Initiate consent request
   - `GET /consent/handle/{handle}` - Check consent status

2. **Data Fetching**
   - `POST /data/fetch` - Fetch account and transaction data
   - Account information includes balances, account numbers, bank details
   - Transaction data includes amounts, descriptions, dates, categories

3. **Webhook Support** (Future Enhancement)
   - Automatic data refresh when consent is approved
   - Real-time updates for account changes

## Security Considerations

### Data Protection

1. **Client-Side Security**
   - API keys are environment variables, not exposed in client code
   - All API calls go through secure HTTPS endpoints
   - User tokens are stored securely in Supabase auth

2. **Server-Side Security**
   - All database operations use RLS (Row Level Security)
   - User data is isolated per authenticated user
   - Consent tokens are encrypted in database

3. **Compliance**
   - Follows RBI Account Aggregator guidelines
   - Data retention policies per user consent
   - Explicit consent required for each data access

## Troubleshooting

### Common Issues

1. **Consent Callback Failed**
   ```
   Error: No consent handle found in callback
   ```
   - **Solution**: Check redirect URI configuration in Setu dashboard
   - Ensure callback URL matches exactly: `/setu/callback`

2. **API Authentication Failed**
   ```
   Error: Failed to initiate consent request
   ```
   - **Solution**: Verify Client ID and Client Secret in `.env`
   - Check if FIU ID is correctly configured

3. **No Accounts Fetched**
   ```
   Error: Failed to fetch account details
   ```
   - **Solution**: Ensure consent is active and not expired
   - Check if user completed consent flow successfully

4. **Database Connection Issues**
   ```
   Error: Failed to store consent request
   ```
   - **Solution**: Verify Supabase connection and RLS policies
   - Check if database migration was applied correctly

### Debug Mode

Enable verbose logging:

```javascript
// In browser console
localStorage.setItem('debug', 'setu:*');
```

### Testing Checklist

- [ ] Environment variables configured
- [ ] Database migration applied
- [ ] Redirect URI matches in Setu dashboard
- [ ] Test consent flow end-to-end
- [ ] Verify account data appears in dashboard
- [ ] Check transaction integration works
- [ ] Test manual sync functionality

## Migration from Gmail Integration

### What Changed

1. **Data Source**: Gmail email parsing → Direct bank API access
2. **Authentication**: Gmail OAuth → Bank consent via AA framework  
3. **Data Quality**: Parsed email text → Structured API responses
4. **Coverage**: Email-dependent → All bank accounts accessible

### Backward Compatibility

- Existing financial accounts remain unchanged
- Previous transactions are preserved
- Users can still upload credit reports
- Manual account creation still available

### User Experience

1. **Before**: Users connected Gmail → System parsed emails → Extracted transactions
2. **After**: Users provide bank consent → System fetches directly → Real-time data

## Support

### Documentation

- [Setu Documentation](https://docs.setu.co/aa)
- [Account Aggregator Guidelines](https://www.rbi.org.in/Scripts/BS_ViewBulletin.aspx?Id=19494)

### Contact

For technical issues:
1. Check this documentation
2. Review Setu dashboard for API status
3. Check browser console for client-side errors
4. Verify database logs for server-side issues

---

## Quick Start Summary

```bash
# 1. Get Setu credentials from bridge.setu.co
# 2. Configure environment
cp .env.example .env
# Edit .env with your credentials

# 3. Apply database migration
supabase db push

# 4. Start development
npm run dev

# 5. Test the flow
# Navigate to Profile → Bank Accounts → Connect Bank Accounts
```

🎉 **Congratulations!** Your Setu Account Aggregator integration is now ready for testing.