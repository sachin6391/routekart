# WhatsApp messages

RouteKart sends the login OTP, the delivery OTP and the tracking link through Meta's WhatsApp Cloud API. Without the keys below, it prints them to the API log instead (fine for development).

## 1. Meta account

1. Create a business portfolio at <https://business.facebook.com>.
2. At <https://developers.facebook.com>, create an app and add **WhatsApp** to it.
3. Add a phone number for sending. It should not be in use in the normal WhatsApp app.
4. Add a payment method. Meta may also ask you to verify the business.
5. Create a **system user** with a permanent token that has the `whatsapp_business_messaging` permission. The token on the app's first page works for a short time only.

## 2. Message templates

Create these in WhatsApp Manager → Message templates, language **English (`en`)**, and wait until Meta approves them.

| Name                     | Category                             | Settings                                                                         |
| ------------------------ | ------------------------------------ | -------------------------------------------------------------------------------- |
| `routekart_login_otp`    | Authentication, **Copy code** button | Security recommendation: on. Expiry: 5 minutes                                   |
| `routekart_delivery_otp` | Authentication, **Copy code** button | Security recommendation: **off** (the customer must tell this code to the rider) |
| `routekart_on_the_way`   | Utility                              | The text below, no buttons                                                       |

Body of `routekart_on_the_way`, with the order number, shop name and tracking link as variables:

```
Your order {{1}} from {{2}} is on the way. Track it here: {{3}} We have sent your delivery code in a separate message. Give it to the rider only when you get your order.
```

Meta decides the final category and price. It does not allow links in authentication templates, so the code and the link are two messages.

## 3. Keys

In `apps/api/.env` (never in git or chat):

```
WHATSAPP_TOKEN=<the system user's token>
WHATSAPP_PHONE_NUMBER_ID=<the phone number ID from Meta, not the phone number>
```

Restart the API. The log says `[notify] sending through whatsapp`. Template names, language and API version can be changed with the other `WHATSAPP_*` lines in `.env.example`.

## 4. Check

Log in on a shop's customer page with your own number. If nothing arrives, look for `[notify]` in the API log: it has Meta's error code.

Known limit: when a number has no WhatsApp, Meta says so only through webhooks, which RouteKart does not read yet. Such a customer gets no OTP.
