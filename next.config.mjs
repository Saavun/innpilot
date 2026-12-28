export default {
  serverExternalPackages: ['@electric-sql/pglite', '@node-rs/argon2', 'pg'],
  // Financial documents may be up to 5 MB.
  experimental: { serverActions: { bodySizeLimit: '6mb' } },
};
