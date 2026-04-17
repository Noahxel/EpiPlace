swagger: "2.0"
info:
  title: "EpiPlace API Gateway"
  version: "1.0.0"
  description: "API Gateway routing all public traffic to Cloud Functions"
schemes:
  - "https"
produces:
  - "application/json"

x-google-backend:
  disable_auth: false

paths:
  # ─── Discord Proxy (Interactions Endpoint) ─────────────────────────────────
  /discord:
    post:
      operationId: discordProxy
      summary: Discord Interactions webhook endpoint
      x-google-backend:
        address: ${discord_proxy_url}
      responses:
        "200":
          description: OK

  # ─── Auth Handler ──────────────────────────────────────────────────────────
  /auth/login:
    get:
      operationId: authLogin
      summary: Redirect to Discord OAuth2
      x-google-backend:
        address: ${auth_handler_url}/login
      responses:
        "302":
          description: Redirect

  /auth/callback:
    post:
      operationId: authCallback
      summary: Exchange Discord OAuth2 code for session token
      x-google-backend:
        address: ${auth_handler_url}/callback
      responses:
        "200":
          description: OK
    options:
      operationId: authCallbackCors
      summary: CORS preflight for auth callback
      x-google-backend:
        address: ${auth_handler_url}/callback
      responses:
        "204":
          description: CORS preflight

  /auth/me:
    get:
      operationId: authMe
      summary: Get current user info from session
      x-google-backend:
        address: ${auth_handler_url}/me
      responses:
        "200":
          description: OK
    options:
      operationId: authMeCors
      summary: CORS preflight for auth me
      x-google-backend:
        address: ${auth_handler_url}/me
      responses:
        "204":
          description: CORS preflight

  # ─── Canvas Reader ─────────────────────────────────────────────────────────
  /canvas:
    get:
      operationId: canvasGetAll
      summary: Get all canvas chunks
      x-google-backend:
        address: ${canvas_reader_url}/
      responses:
        "200":
          description: OK
    options:
      operationId: canvasGetAllCors
      summary: CORS preflight for canvas
      x-google-backend:
        address: ${canvas_reader_url}/
      responses:
        "204":
          description: CORS preflight

  /canvas/chunks:
    get:
      operationId: canvasGetChunks
      summary: Get specific canvas chunks by IDs
      x-google-backend:
        address: ${canvas_reader_url}/chunks
      parameters:
        - name: ids
          in: query
          type: string
          required: true
      responses:
        "200":
          description: OK
    options:
      operationId: canvasGetChunksCors
      summary: CORS preflight for canvas chunks
      x-google-backend:
        address: ${canvas_reader_url}/chunks
      responses:
        "204":
          description: CORS preflight

  /canvas/pixel:
    get:
      operationId: canvasGetPixel
      summary: Get single pixel info
      x-google-backend:
        address: ${canvas_reader_url}/pixel
      parameters:
        - name: x
          in: query
          type: integer
          required: true
        - name: y
          in: query
          type: integer
          required: true
      responses:
        "200":
          description: OK
    options:
      operationId: canvasGetPixelCors
      summary: CORS preflight for canvas pixel
      x-google-backend:
        address: ${canvas_reader_url}/pixel
      responses:
        "204":
          description: CORS preflight

  /canvas/session:
    get:
      operationId: canvasGetSession
      summary: Get current session state
      x-google-backend:
        address: ${canvas_reader_url}/session
      responses:
        "200":
          description: OK
    options:
      operationId: canvasGetSessionCors
      summary: CORS preflight for canvas session
      x-google-backend:
        address: ${canvas_reader_url}/session
      responses:
        "204":
          description: CORS preflight

  /canvas/changes:
    get:
      operationId: canvasGetChanges
      summary: Get canvas chunks modified since a given timestamp
      x-google-backend:
        address: ${canvas_reader_url}/changes
      parameters:
        - name: since
          in: query
          type: string
          required: true
      responses:
        "200":
          description: OK
    options:
      operationId: canvasGetChangesCors
      summary: CORS preflight for canvas changes
      x-google-backend:
        address: ${canvas_reader_url}/changes
      responses:
        "204":
          description: CORS preflight

  /canvas/ratelimit:
    get:
      operationId: canvasGetRateLimit
      summary: Get rate limit status for a user
      x-google-backend:
        address: ${canvas_reader_url}/ratelimit
      parameters:
        - name: userId
          in: query
          type: string
          required: true
      responses:
        "200":
          description: OK
    options:
      operationId: canvasGetRateLimitCors
      summary: CORS preflight for canvas ratelimit
      x-google-backend:
        address: ${canvas_reader_url}/ratelimit
      responses:
        "204":
          description: CORS preflight

  # ─── Web Proxy (Pixel Draw) ────────────────────────────────────────────────
  /draw:
    post:
      operationId: webProxyDraw
      summary: Submit a pixel draw event
      x-google-backend:
        address: ${web_proxy_url}
      responses:
        "202":
          description: Accepted
    options:
      operationId: webProxyDrawCors
      summary: CORS preflight for draw
      x-google-backend:
        address: ${web_proxy_url}
      responses:
        "204":
          description: CORS preflight
