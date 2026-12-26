import handleApiRequest from "../server/app.js";

export default async function handler(req, res) {
  return handleApiRequest(req, res);
}
