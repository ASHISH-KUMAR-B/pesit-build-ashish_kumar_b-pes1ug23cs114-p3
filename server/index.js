const express = require('express');
const path = require('path');
const { loadReport, DEFAULT_REPORT_DATE } = require('./report');

const app = express();
const PORT = process.env.PORT || 3000;

app.get('/api/report', (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : DEFAULT_REPORT_DATE;
  try { res.json(loadReport(date)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

const dist = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(dist));
app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));

app.listen(PORT, () => console.log(`Late delivery report: http://localhost:${PORT}`));
