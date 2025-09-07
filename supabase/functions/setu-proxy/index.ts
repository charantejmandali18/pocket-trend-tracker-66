import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders } from "../_shared/cors.ts";

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { method, endpoint, body: requestBody, headers: clientHeaders } = await req.json();
    
    // Setu API configuration
    const SETU_BASE_URL = 'https://dg-sandbox.setu.co';
    const CLIENT_ID = Deno.env.get('SETU_CLIENT_ID');
    const CLIENT_SECRET = Deno.env.get('SETU_CLIENT_SECRET');
    
    if (!CLIENT_ID || !CLIENT_SECRET) {
      return new Response(
        JSON.stringify({ error: 'Setu credentials not configured' }), 
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    // Prepare headers for Setu API
    const setuHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Client-Id': CLIENT_ID,
      'Client-Secret': CLIENT_SECRET,
    };

    // Make request to Setu API
    const setuResponse = await fetch(`${SETU_BASE_URL}${endpoint}`, {
      method: method || 'POST',
      headers: setuHeaders,
      body: requestBody ? JSON.stringify(requestBody) : undefined,
    });

    const responseData = await setuResponse.json();
    
    return new Response(
      JSON.stringify(responseData),
      {
        status: setuResponse.status,
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        }
      }
    );

  } catch (error) {
    console.error('Setu proxy error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error', details: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});