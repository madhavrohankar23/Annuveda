import { connect, disconnect } from '../src/db.js'
import { User } from '../src/models.js'
import { email } from '../src/schemas.js'

try {
  const target = email.parse(process.argv[2])
  await connect()
  const result = await User.updateOne({ email: target }, { role: 'admin' })
  if (!result.matchedCount) throw new Error('Register the user before granting access.')
  console.log('Administrator role granted.')
} catch (error) {
  console.error('Could not grant admin role:', error.message)
  process.exitCode = 1
} finally { await disconnect() }
