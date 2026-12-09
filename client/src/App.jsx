import React, { useEffect, useState } from 'react';

const cell = { border: '1px solid #ccc', padding: '6px 12px', textAlign: 'right' };
const head = { ...cell, background: '#f0f0f0' };

export default function App() {
  const [date, setDate] = useState('2026-12-08');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [showNotes, setShowNotes] = useState(false);

  useEffect(() => {
    setError('');
    fetch(`/api/report?date=${date}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Server error'))))
      .then(setData)
      .catch((e) => setError(e.message));
  }, [date]);

  return (
    <div style={{ fontFamily: 'sans-serif', margin: 24 }}>
      <h1>Late Delivery Report</h1>
      <label>
        Report date:{' '}
        <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </label>
      {error && <p style={{ color: 'red' }}>{error}</p>}
      {!data && !error && <p>Loading...</p>}
      {data && (
        <>
          <h2>Per hub (worst first)</h2>
          <table style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ ...head, textAlign: 'left' }}>Hub</th>
                <th style={head}>Shipments due</th>
                <th style={head}>Delivered on time</th>
                <th style={head}>Breached</th>
                <th style={head}>Breach %</th>
              </tr>
            </thead>
            <tbody>
              {data.hubs.map((h) => (
                <tr key={h.hub}>
                  <td style={{ ...cell, textAlign: 'left' }}>{h.hub}</td>
                  <td style={cell}>{h.due}</td>
                  <td style={cell}>{h.onTime}</td>
                  <td style={cell}>{h.breached}</td>
                  <td style={cell}>{h.breachPct}%</td>
                </tr>
              ))}
              <tr style={{ fontWeight: 'bold' }}>
                <td style={{ ...cell, textAlign: 'left' }}>Total</td>
                <td style={cell}>{data.totals.due}</td>
                <td style={cell}>{data.totals.onTime}</td>
                <td style={cell}>{data.totals.breached}</td>
                <td style={cell}>{data.totals.breachPct}%</td>
              </tr>
            </tbody>
          </table>

          <h2>Data notes ({data.issues.length})</h2>
          <button onClick={() => setShowNotes(!showNotes)}>{showNotes ? 'Hide' : 'Show'}</button>
          {showNotes && (
            <ul>
              {data.issues.map((i, k) => (
                <li key={k}><b>{i.shipment_id}</b>: {i.issue}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
