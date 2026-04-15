import fs from 'fs';
import https from 'https';

https.get('https://docs.apollo.io/docs/retrieve-mobile-phone-numbers-for-contacts', (res) => {
  let data = '';
  res.on('data', (chunk) => {
    data += chunk;
  });
  res.on('end', () => {
    fs.writeFileSync('apollo-docs2.html', data);
    console.log('Downloaded');
  });
});
