# API testing guide

Start the server with `uvicorn app.main:app --reload`, open `http://127.0.0.1:8000/docs`.

## 1. Health
`GET /health` — no token.

## 2. Login
`POST /api/v1/auth/login`
```json
{
  "email": "admin@tekgenie.com",
  "password": "Admin@123",
  "role": "admin",
  "organization_slug": "tekgenie-demo"
}
```
Copy `access_token` and `refresh_token` from the response.

## 3. Authorize Swagger
Click **Authorize** and paste:
`Bearer YOUR_ACCESS_TOKEN`
If Swagger's HTTPBearer dialog expects only the token, paste the raw token. Swagger adds the Bearer prefix.

## 4. Current user
`GET /api/v1/auth/me`

## 5. Admin dashboard
`GET /api/v1/admin/dashboard`

Expected shape:
```json
{
  "total_users": 3,
  "active_users": 3,
  "inactive_users": 0,
  "total_admins": 1,
  "total_candidates": 1
}
```
Counts may differ if you added more users.

`POST /api/v1/admin/users`
```json
{
  "password": "ChangeThis!12345",
}
```
Password must be at least 12 characters.

## 7. List users

## 8. Update user
`PATCH /api/v1/admin/users/USER_UUID`
```json
```

## 9. Deactivate user
`DELETE /api/v1/admin/users/USER_UUID`

This is a soft-deactivation; the user row is retained.

## 10. Refresh token
`POST /api/v1/auth/refresh`
```json
{"refresh_token": "REFRESH_TOKEN_FROM_LOGIN"}
```
Refresh tokens rotate: the old token is revoked and a new pair is returned.

## 11. Logout
`POST /api/v1/auth/logout` with Authorization header:
```json
{"refresh_token": "CURRENT_REFRESH_TOKEN"}
```

## Common responses
- `401`: missing/invalid access token or invalid credentials
- `403`: authenticated user lacks the required role
- `404`: user does not exist in your organization
- `409`: email already exists in your organization
- `422`: request validation failed
