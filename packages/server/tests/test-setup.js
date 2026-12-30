// Tests must never send real Server酱 notifications or use production tokens.
process.env.NODE_ENV = 'test'
process.env.SCT_SENDKEY = ''
