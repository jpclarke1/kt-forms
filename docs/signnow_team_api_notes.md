# SignNow Team API Notes

## Key Findings

Based on the SignNow API documentation, to access templates from a teamspace:

1. **Get User's Teams**: `GET /v2/teams` - Returns list of teams the user belongs to
   - Returns team `id`, `name`, `type`, `role`

2. **Team Folders**: The Team folders section only has:
   - Enable Documents folder (POST)
   - Disable Documents folder (DELETE)
   - No direct "get templates from team" endpoint visible

3. **Folder API**: `GET /user/folder` - Get all folders
   - `GET /v2/folder/{document_template_folder_id}` - Get pinned templates from a folder

## Strategy for Teamspace Templates

The approach should be:
1. First call `GET /v2/teams` to get the user's team IDs
2. Then call `GET /user/folder` to get all folders (which should include team folders)
3. For each folder, check if it contains templates
4. Use `GET /v2/folder/{folder_id}` with the templates folder to get pinned templates

Alternative: The standard `GET /user/documentsv2` endpoint may include team documents if the user has access.

## GoTo SMS API Notes

From the GoTo documentation:
- Endpoint: `POST https://api.jive.com/messaging/v1/messages`
- Required fields:
  - `ownerPhoneNumber`: The phone number sending the SMS (must be a GoTo number)
  - `contactPhoneNumbers`: Array of recipient phone numbers
  - `body`: The message text
- Authentication: Bearer token (Personal Access Token)

The user needs to provide their GoTo phone number (the number they own in GoTo that will send SMS).
