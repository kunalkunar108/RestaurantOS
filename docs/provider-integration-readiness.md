# Payment, email and WhatsApp integration readiness

RestaurantOS now includes tenant-isolated provider configuration and delivery code. No provider accounts or credentials are assumed to exist.

## Razorpay guest checkout

- Each restaurant owner/manager enters its own Razorpay Key ID, Key Secret and Webhook Secret in Integrations.
- Credentials are encrypted with AES-256-GCM and stored in the service-role-only tenant credential vault.
- Guest QR checkout creates a Razorpay order using that tenant's credentials; the UI only shows Pay Online when that workspace has enabled payments and saved credentials.
- Checkout signature verification calls Razorpay's payment API; the webhook independently verifies the X-Razorpay-Signature header and reconciles captured payments into the append-only payment ledger.
- A partial unique index prevents multiple open checkout orders for one restaurant order; payment references are idempotent.
- INR is currently the only supported Razorpay settlement currency.
- Webhook URL: https://YOUR-RESTAURANTOS-DOMAIN/api/payments/razorpay/webhook.
- Subscribe to payment.captured and payment.failed. Keep payments disabled until a sandbox payment and webhook have both been verified.

## Guest email and WhatsApp

- QR checkout optionally captures guest email and requires a separate explicit checkbox before WhatsApp order updates.
- Order creation and status transitions enqueue per-channel outbox jobs. Jobs are claimed with row locks and retry with backoff. The worker endpoints are implemented, but a five-minute external scheduler is still required because the connected Vercel Hobby plan supports daily cron only.
- Each restaurant stores its own Brevo or Meta credentials encrypted in the tenant credential vault; the worker does not send using one CURAKART settlement or sender account on behalf of unrelated restaurants.
- Brevo credentials: API key, verified sender email and sender name.
- Meta credentials: permanent access token, phone number ID, WABA ID, approved order template name, approved reservation template name/language and Graph API version. The order template has five body parameters: guest name, restaurant name, order number, order status, order total. The reservation template has five body parameters: guest name, restaurant name, reservation event, localized reservation date/time, party size.
- WhatsApp order and reservation delivery is skipped unless the guest explicitly opts in. Only approved transactional templates should be used.
- Reservation requests and status transitions also use the tenant's encrypted Meta credentials and require explicit guest WhatsApp opt-in. Reservation and order notifications have separate approved template names.

## Required server environment

- SUPABASE_SERVICE_ROLE_KEY — server-only Supabase admin access.
- INTEGRATION_ENCRYPTION_KEY — base64-encoded 32-byte key; generate with openssl rand -base64 32. Back this up securely. Losing it makes stored provider credentials unrecoverable.
- NOTIFICATION_WORKER_SECRET and CRON_SECRET — high-entropy worker/cron authorization secrets.
- Subscription reminder delivery still requires BREVO_API_KEY and BREVO_SENDER_EMAIL at the CURAKART platform level.
- Meta credentials are entered per restaurant in the Integrations screen; no shared CURAKART Meta sender is used for guest messages.

Never use NEXT_PUBLIC_ for secrets. Never commit credentials or place secrets in client-side settings. Tenant provider credentials are encrypted at rest; only server routes with the service-role key can read them.

## Remaining provider acceptance

Credentials being saved is not proof of provider operation. Guest order workers must be scheduled externally every five minutes or run on a Vercel Pro cron plan. Before launch, test Razorpay sandbox checkout, captured-payment webhook and duplicate webhook delivery; verify Brevo sender and a test guest email; verify Meta template approval, opt-in, successful delivery and provider rejection/retry behavior. Keep each channel disabled until its own tests pass.
