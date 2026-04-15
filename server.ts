import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import dotenv from 'dotenv';

// Load environment variables from .env file
dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '50mb' }));

  // In-memory store for webhook results
  const webhookResults = new Map<string, any>();

  // Proxy endpoint for Apollo API to bypass CORS
  app.post('/api/search/person', async (req, res) => {
    try {
      const { api_key, linkedin_url, reveal_personal_emails, reveal_phone_number, run_waterfall_email, run_waterfall_phone } = req.body;
      
      const payload: any = { 
        linkedin_url,
        reveal_personal_emails: reveal_personal_emails === true,
        reveal_phone_number: reveal_phone_number === true
      };

      if (run_waterfall_email === true) {
        payload.run_waterfall_email = true;
      }
      if (run_waterfall_phone === true) {
        payload.run_waterfall_phone = true;
      }
      
      if (reveal_phone_number === true || run_waterfall_email === true || run_waterfall_phone === true) {
        // Construct webhook URL using the Host header to ensure it's publicly accessible
        const host = req.headers['x-forwarded-host'] || req.headers.host;
        const protocol = req.headers['x-forwarded-proto'] || 'https';
        const baseUrl = process.env.APP_URL || `${protocol}://${host}`;
        payload.webhook_url = `${baseUrl.replace(/\/$/, '')}/api/search/webhook`;
        console.log('Setting webhook URL to:', payload.webhook_url);
      }
      
      // If we are not explicitly asking to reveal, we should just search
      // Apollo's POST /match endpoint might consume credits by default if not careful,
      // but passing only linkedin_url should be safe.
      // However, to be absolutely sure, we can use the GET /match endpoint for initial search if needed,
      // but POST is required for webhooks. We will stick to POST but ensure reveal flags are strictly controlled.
      const response = await fetch('https://api.apollo.io/api/v1/people/match', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache',
          'X-Api-Key': api_key,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      console.log(`Apollo sync response for ${linkedin_url}:`, JSON.stringify(data).substring(0, 300));
      res.status(response.status).json(data);
    } catch (error: any) {
      console.error('Proxy error:', error);
      res.status(500).json({ error: 'Proxy server error', details: error.message });
    }
  });

  // Webhook endpoint to receive data from Apollo
  app.post('/api/search/webhook', (req, res) => {
    try {
      const data = req.body;
      console.log('--- Webhook received ---');
      console.log(JSON.stringify(data, null, 2).substring(0, 2000));
      
      const processPerson = (person: any) => {
        if (person && person.id) {
          console.log(`Storing webhook result for ID: ${person.id}`);
          webhookResults.set(person.id, person);
          // Keep for 30 minutes
          setTimeout(() => {
            webhookResults.delete(person.id);
          }, 30 * 60 * 1000);
        }
      };

      // Recursively search for objects with 'id'
      const findAndProcessPersons = (obj: any) => {
        if (!obj || typeof obj !== 'object') return;
        
        // Apollo webhook might have 'id' and 'phone_numbers' or 'emails' or 'waterfall'
        if (obj.id && typeof obj.id === 'string') {
          // If it looks like a person object (has typical person fields)
          if (obj.first_name || obj.last_name || obj.name || obj.email || obj.emails || obj.phone_numbers || obj.mobile_phone || obj.waterfall || obj.contact_emails) {
            processPerson(obj);
          } else if (obj.status === 'success' || obj.status === 'no_match') {
            // Sometimes the object itself is the wrapper but has the ID
            processPerson(obj);
          }
        }
        
        for (const key in obj) {
          if (Array.isArray(obj[key])) {
            obj[key].forEach(findAndProcessPersons);
          } else if (typeof obj[key] === 'object') {
            findAndProcessPersons(obj[key]);
          }
        }
      };

      if (Array.isArray(data)) {
        data.forEach(findAndProcessPersons);
      } else {
        findAndProcessPersons(data);
      }
      
      res.status(200).send('OK');
    } catch (error) {
      console.error('Webhook error:', error);
      res.status(500).send('Error');
    }
  });

  // Polling endpoint for the frontend to check webhook results
  app.get('/api/search/webhook-result/:id', (req, res) => {
    const personId = req.params.id;
    if (webhookResults.has(personId)) {
      const data = webhookResults.get(personId);
      // We can delete it after retrieving, or keep it. Let's keep it until timeout.
      res.json({ status: 'success', data });
    } else {
      res.json({ status: 'pending' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
