const express = require('express');
const cors = require('cors');

const app = express();

// Enable standard CORS + Private Network Access for your Vercel App
app.use(cors({ origin: '*' }));
app.use((req, res, next) => {
  if (req.headers['access-control-request-private-network']) {
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use(express.json());

// --- ROUTES ---

// Health check endpoint
app.get('/health', (req, res) => {
  console.log(`[${new Date().toISOString()}] /health hit`);
  res.json({ 
    status: "healthy", 
    timestamp: new Date() 
  });
});

// Simple test endpoint
app.get('/test', (req, res) => {
  console.log(`[${new Date().toISOString()}] /test hit`);
  res.json({ 
    success: true, 
    message: "Greetings from the bare-bones test server!" 
  });
});

// Start the server on port 3001
const PORT = 3001;
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Test server fully open on port ${PORT}`);
    });