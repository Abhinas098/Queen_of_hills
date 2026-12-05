module.exports = (req, res, next) => {
  const key = req.headers['x-api-key'];
  if (!key || key !== process.env.TALLY_API_KEY) {
    return res.status(401).json({ success: false, status: 401, message: 'Invalid or missing API key' });
  }
  next();
};
