const location = process.argv[2] === 'gateway' ? 'http://gateway' : 'http://127.0.0.1:3000'
const response = await fetch(location + '/api/health/ready', { signal: AbortSignal.timeout(5000) })
console.log(location, response.status, await response.text())
process.exitCode = response.ok ? 0 : 1
