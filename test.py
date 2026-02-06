import time
import anthropic

start = time.time()
client = anthropic.Anthropic(api_key="your-key")

response = client.messages.create(
    model="claude-3-sonnet-20240229",  # Use Sonnet for speed test
    max_tokens=100,
    messages=[{"role": "user", "content": "Say 'hello'"}]
)

print(f"Response time: {time.time() - start:.2f} seconds")
print(f"Tokens: {response.usage}")