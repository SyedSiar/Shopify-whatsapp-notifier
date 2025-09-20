// server.js
require('isomorphic-fetch');
const express = require('express');
const { shopifyApi, ApiVersion, Session } = require('@shopify/shopify-api-node');
const session = require('express-session');

const app = express();
const port = process.env.PORT || 3000;

// Configure Shopify Context
const shopify = shopifyApi({
  apiKey: process.env.SHOPIFY_API_KEY,
  apiSecretKey: process.env.SHOPIFY_API_SECRET,
  scopes: process.env.SCOPES,
  hostName: new URL(process.env.HOST).origin,
  hostScheme: 'https',
  apiVersion: ApiVersion.July23,
  isEmbeddedApp: true,
});

// Middleware
app.use(express.static('public'));
app.use(express.json());
app.use(session({ secret: 'my-secret', resave: false, saveUninitialized: true }));

// Middleware to load the current session
app.use(async (req, res, next) => {
  try {
    const session = await shopify.session.customAppSession(req.query.shop);
    req.session = session;
    next();
  } catch (error) {
    next(error);
  }
});

// 1. Main Route - Serves the Admin Interface
app.get('/', async (req, res) => {
  try {
    res.sendFile(__dirname + '/public/index.html');
  } catch (error) {
    console.error(error);
    res.status(500).send('Error loading the app.');
  }
});

// 2. OAuth Route - Handles Installing the App
app.get('/auth', async (req, res) => {
  try {
    const authRoute = await shopify.auth.begin({
      shop: req.query.shop,
      callbackPath: '/auth/callback',
      isOnline: false,
    });
    res.redirect(authRoute);
  } catch (error) {
    console.error(error);
    res.status(500).send('Authentication failed.');
  }
});

// 3. OAuth Callback Route - Where Shopify redirects after installation
app.get('/auth/callback', async (req, res) => {
  try {
    const session = await shopify.auth.callback({
      rawRequest: req,
      rawResponse: res,
    });
    // Store the access token (in a real app, you'd use a database)
    // For this simple version, we'll rely on the session
    res.redirect('/'); // Go back to the main app page
  } catch (error) {
    console.error(error);
    res.status(500).send('Failed to complete authentication.');
  }
});

// 4. API Endpoint - Fetches Orders for the Frontend
app.get('/api/orders', async (req, res) => {
  try {
    const client = new shopify.clients.Graphql({ session: req.session });
    const data = await client.query({
      data: `{
        orders(first: 10, query: "financial_status:paid", sortKey: CREATED_AT, reverse: true) {
          edges {
            node {
              id
              name
              createdAt
              currentTotalPrice { amount currencyCode }
              lineItems(first: 10) {
                edges {
                  node {
                    title
                    quantity
                  }
                }
              }
              customer {
                firstName
                lastName
                phone
              }
            }
          }
        }
      }`,
    });
    const orders = data.body.data.orders.edges.map(edge => edge.node);
    res.status(200).json(orders);
  } catch (error) {
    console.error('API Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Start the Server
app.listen(port, () => {
  console.log(`App running on port ${port}`);
});