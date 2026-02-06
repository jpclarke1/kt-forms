# GoTo SMS API Notes

## API Endpoint
- URL: `https://api.goto.com/messaging/v1/messages`
- Method: POST

## Request Body Format
```json
{
  "ownerPhoneNumber": "+15145550100",  // The GoTo phone number to send FROM
  "contactPhoneNumbers": ["+15145550199"],  // Array of recipients
  "body": "Message content"
}
```

## Key Requirements
1. Need `messaging.v1.send` OAuth scope
2. The `ownerPhoneNumber` must be a GoTo phone number assigned to the user in GoTo Admin
3. Personal Access Token should work as Bearer token

## Issue Identified
- The current implementation uses `from` and `to` fields instead of `ownerPhoneNumber` and `contactPhoneNumbers`
- Need to update the request body format
- Need a GoTo phone number configured as the sender (ownerPhoneNumber)
