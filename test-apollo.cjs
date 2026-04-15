const https = require('https');

function testApollo(path) {
  const data = JSON.stringify({
    api_key: 'dummy',
    linkedin_url: 'https://www.linkedin.com/in/kcorbitt/'
  });

  const options = {
    hostname: 'api.apollo.io',
    port: 443,
    path: path,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': data.length
    }
  };

  const req = https.request(options, res => {
    let body = '';
    res.on('data', d => body += d);
    res.on('end', () => console.log(path, res.statusCode, body));
  });

  req.on('error', error => {
    console.error(error);
  });

  req.write(data);
  req.end();
}

testApollo('/v1/people/match');
testApollo('/api/v1/people/match');
