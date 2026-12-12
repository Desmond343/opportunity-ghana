import { handleVercelApiRequest } from '../server/vercelApiHandler.ts';

/**
 * Catch-all Vercel Serverless Function entry point for Opportunity Ghana API.
 * Handles /api/* endpoints across all dynamic subpaths cleanly.
 */
export default async function handler(req: any, res: any) {
  return handleVercelApiRequest(req, res);
}
