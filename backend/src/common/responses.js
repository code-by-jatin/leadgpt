export function success(response, data, message = 'Success', status = 200) {
  return response.status(status).json({ success: true, message, data });
}

export function paginated(response, data, page, limit, total, message = 'Success') {
  return response.json({
    success: true, message, data,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
}
