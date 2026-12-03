const response = (res, statusCode, message, data, meta) => {
  const body = {
    code: statusCode,
    status: statusCode < 400 ? "success" : "failed",
    message,
    data,
  };
  if (meta !== undefined) {
    body.meta = meta;
  }
  return res.status(statusCode).json(body).end();
};

export default response;
