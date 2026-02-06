import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, AlertCircle } from "lucide-react";

export default function Login() {
  const [, setLocation] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const utils = trpc.useUtils();

  // Check if user already has a session
  const authQuery = trpc.auth.meStandalone.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  // If user is already logged in, redirect to dashboard
  useEffect(() => {
    if (authQuery.isFetched && authQuery.data) {
      window.location.href = "/";
    }
  }, [authQuery.isFetched, authQuery.data]);

  const loginMutation = trpc.auth.login.useMutation({
    onSuccess: async (data) => {
      if (data.success) {
        // Invalidate auth queries to force refetch
        await utils.auth.meStandalone.invalidate();
        // Redirect to dashboard
        window.location.href = "/";
      } else {
        setError(data.error || "Login failed");
      }
    },
    onError: (err) => {
      setError(err.message || "An error occurred during login");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!email || !password) {
      setError("Please enter both email and password");
      return;
    }

    loginMutation.mutate({ email, password });
  };

  // Loading state while checking auth
  if (authQuery.isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <div className="mx-auto mb-4 flex flex-col items-center gap-2">
              <img src="/kids-teens-logo.png" alt="Kids & Teens Medical Group" className="h-14 w-auto" />
              <span className="font-bold text-2xl tracking-tight">
                <span className="bg-gradient-to-r from-primary to-primary/70 bg-clip-text text-transparent">Mod</span>
                <span className="text-foreground">ulo</span>
              </span>
            </div>
            <CardDescription>Forms Manager</CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </CardContent>
        </Card>
      </div>
    );
  }

  // Show login form
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4 flex flex-col items-center gap-2">
            <img src="/kids-teens-logo.png" alt="Kids & Teens Medical Group" className="h-14 w-auto" />
            <span className="font-bold text-2xl tracking-tight">
              <span className="bg-gradient-to-r from-primary to-primary/70 bg-clip-text text-transparent">Mod</span>
              <span className="text-foreground">ulo</span>
            </span>
          </div>
          <CardDescription className="space-y-1">
            <span className="block">Forms Manager</span>
            <span className="block text-xs text-muted-foreground/70">A Kids & Teens Product</span>
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                disabled={loginMutation.isPending}
              />
            </div>
            
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Button
                  type="button"
                  variant="link"
                  className="px-0 text-sm text-muted-foreground"
                  onClick={() => setLocation("/forgot-password")}
                >
                  Forgot password?
                </Button>
              </div>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                disabled={loginMutation.isPending}
              />
            </div>
          </CardContent>
          
          <CardFooter className="flex flex-col gap-4">
            <Button
              type="submit"
              className="w-full"
              disabled={loginMutation.isPending}
            >
              {loginMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                "Sign in"
              )}
            </Button>
            
            <p className="text-center text-sm text-muted-foreground">
              Don't have an account?{" "}
              <span className="text-muted-foreground/70">
                Contact your administrator for an invite link.
              </span>
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
