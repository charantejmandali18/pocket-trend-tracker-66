import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { CheckCircle, AlertCircle, RefreshCw, ArrowLeft } from 'lucide-react';
import { useSetuAA } from '@/hooks/useSetuAA';
import { useToast } from '@/hooks/use-toast';
import { useApp } from '@/contexts/AppContext';

const SetuCallback = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { handleConsentCallback, isProcessing } = useSetuAA();
  const { toast } = useToast();
  const { user } = useApp();
  
  const [status, setStatus] = useState<'loading' | 'success' | 'error' | 'rejected'>('loading');
  const [message, setMessage] = useState('Processing consent response...');
  const [hasProcessedCallback, setHasProcessedCallback] = useState(false);

  useEffect(() => {
    const processCallback = async () => {
      // Wait for user to be available
      if (!user) {
        console.log('⏳ Waiting for user context to load...');
        setMessage('Loading user session...');
        return;
      }

      if (hasProcessedCallback) {
        console.log('✅ Callback already processed, skipping...');
        return;
      }

      console.log('🔄 Starting consent callback processing with user:', user.id);
      setHasProcessedCallback(true);

      // Debug: Log all URL parameters
      console.log('All URL parameters:', Object.fromEntries(searchParams.entries()));
      
      // Get consent handle from URL parameters (try multiple possible names)
      const consentHandle = searchParams.get('consentHandle') || 
                           searchParams.get('consent_handle') || 
                           searchParams.get('consentId') ||
                           searchParams.get('consent_id') ||
                           searchParams.get('id');
      const consentStatus = searchParams.get('status') || searchParams.get('consent_status');
      const error = searchParams.get('error');

      if (error) {
        setStatus('error');
        setMessage(`Error: ${error}`);
        return;
      }

      if (consentStatus === 'rejected' || consentStatus === 'REJECTED') {
        setStatus('rejected');
        setMessage('You have rejected the consent request. Your bank accounts were not connected.');
        return;
      }

      if (!consentHandle) {
        console.error('No consent handle found. Available parameters:', Object.fromEntries(searchParams.entries()));
        setStatus('error');
        setMessage(`No consent handle found in the callback. Available parameters: ${JSON.stringify(Object.fromEntries(searchParams.entries()))}. Please try the consent flow again.`);
        return;
      }

      console.log('Found consent handle:', consentHandle);

      try {
        // Check if consent was successful based on URL parameters
        const isSuccess = searchParams.get('success') === 'true' || 
                          !searchParams.get('error');
        
        console.log('🚀 Processing consent callback with success:', isSuccess);
        setMessage('Processing consent approval...');
                          
        const success = await handleConsentCallback(consentHandle, isSuccess);
        
        if (success) {
          setStatus('success');
          setMessage('Successfully connected to your bank accounts! Go to Profile page to sync your data.');
        } else {
          setStatus('error');
          setMessage('Failed to process consent approval. Please try again.');
        }
      } catch (error) {
        console.error('Callback processing error:', error);
        setStatus('error');
        setMessage('An unexpected error occurred while processing the consent.');
      }
    };

    // Run when user becomes available and we haven't processed yet
    if (searchParams.toString()) {
      processCallback();
    }
  }, [user, searchParams, handleConsentCallback, hasProcessedCallback]);

  const getStatusIcon = () => {
    switch (status) {
      case 'loading':
        return <RefreshCw className="h-12 w-12 text-blue-500 animate-spin" />;
      case 'success':
        return <CheckCircle className="h-12 w-12 text-green-500" />;
      case 'rejected':
        return <AlertCircle className="h-12 w-12 text-yellow-500" />;
      case 'error':
        return <AlertCircle className="h-12 w-12 text-red-500" />;
      default:
        return <RefreshCw className="h-12 w-12 text-blue-500" />;
    }
  };

  const getStatusColor = () => {
    switch (status) {
      case 'success':
        return 'text-green-600';
      case 'rejected':
        return 'text-yellow-600';
      case 'error':
        return 'text-red-600';
      default:
        return 'text-blue-600';
    }
  };

  const handleReturnToProfile = () => {
    navigate('/profile');
  };

  const handleTryAgain = () => {
    navigate('/profile?tab=account-aggregator');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 p-4">
      <Card className="max-w-md w-full">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            {getStatusIcon()}
          </div>
          <CardTitle className={`text-xl ${getStatusColor()}`}>
            {status === 'loading' && 'Processing Consent'}
            {status === 'success' && 'Consent Approved'}
            {status === 'rejected' && 'Consent Rejected'}
            {status === 'error' && 'Processing Error'}
          </CardTitle>
        </CardHeader>
        
        <CardContent className="space-y-4">
          <Alert>
            <AlertDescription>
              {message}
            </AlertDescription>
          </Alert>

          {status === 'success' && (
            <div className="space-y-3">
              <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-lg">
                <h4 className="font-medium text-green-800 dark:text-green-200 mb-2">
                  What happens next?
                </h4>
                <ul className="text-sm text-green-700 dark:text-green-300 space-y-1">
                  <li>• Your bank accounts are now connected</li>
                  <li>• Go to Profile page to sync your account data</li>
                  <li>• Click "Sync Data" to fetch your financial information</li>
                  <li>• Data will be automatically updated based on your consent</li>
                </ul>
              </div>
            </div>
          )}

          {status === 'rejected' && (
            <div className="space-y-3">
              <div className="bg-yellow-50 dark:bg-yellow-900/20 p-4 rounded-lg">
                <h4 className="font-medium text-yellow-800 dark:text-yellow-200 mb-2">
                  Why connect your accounts?
                </h4>
                <ul className="text-sm text-yellow-700 dark:text-yellow-300 space-y-1">
                  <li>• Automatically sync account balances</li>
                  <li>• Import transaction history</li>
                  <li>• Get comprehensive financial insights</li>
                  <li>• Secure and regulated by RBI guidelines</li>
                </ul>
              </div>
            </div>
          )}

          {status === 'error' && (
            <div className="space-y-3">
              <div className="bg-red-50 dark:bg-red-900/20 p-4 rounded-lg">
                <h4 className="font-medium text-red-800 dark:text-red-200 mb-2">
                  Troubleshooting
                </h4>
                <ul className="text-sm text-red-700 dark:text-red-300 space-y-1">
                  <li>• Check your internet connection</li>
                  <li>• Ensure you completed the consent process</li>
                  <li>• Try initiating a new consent request</li>
                  <li>• Contact support if the issue persists</li>
                </ul>
              </div>
            </div>
          )}

          <div className="flex space-x-2 pt-4">
            <Button
              variant="outline"
              onClick={handleReturnToProfile}
              className="flex-1"
              disabled={isProcessing}
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Profile
            </Button>
            
            {(status === 'error' || status === 'rejected') && (
              <Button
                onClick={handleTryAgain}
                className="flex-1"
                disabled={isProcessing}
              >
                Try Again
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default SetuCallback;