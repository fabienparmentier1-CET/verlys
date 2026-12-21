export const config = {
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 8000),
  superadminEmail: process.env.SUPERADMIN_EMAIL || 'fabienparmentier1@gmail.com',
  superadminPassword: process.env.SUPERADMIN_PASSWORD || '1234',
  sessionDays: 7
};
