declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    K30_BRIDGE_TOKEN?: string;
    K30_DEVICE_SERIAL?: string;
    BUCKET?: R2Bucket;
  }
}
