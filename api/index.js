const handleRequest = require("../server");

module.exports = function rolecheckVercelHandler(req, res) {
  return handleRequest(req, res);
};
