import { handleVercelApiRequest } from '../server/vercelApiHandler.ts';

/**
 * Vercel Serverless Function entry point for Opportunity Ghana API.
 * Uses lightweight direct routing for Google Sheets and JSON-guarded lazy loading for main app routes.
 */
export default async function handler(req: any, res: any) {
  return handleVercelApiRequest(req, res);
}
