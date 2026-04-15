import fs from 'fs';
import https from 'https';

https.get('https://docs.apollo.io/docs/enrich-phone-and-email-using-data-waterfall', (res) => {
  let data = '';
  res.on('data', (chunk) => {
    data += chunk;
  });
  res.on('end', () => {
    fs.writeFileSync('apollo-docs.html', data);
    console.log('Downloaded');
  });
});
