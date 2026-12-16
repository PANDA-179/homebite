// Vercel runs this file as one serverless function for every /api/... request (see vercel.json).
// The website files in public/ are served by Vercel directly.
module.exports = require('../server').handler;
