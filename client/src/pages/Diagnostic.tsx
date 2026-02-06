import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, AlertTriangle, CheckCircle, Languages } from "lucide-react";

export default function Diagnostic() {
  const [visitCode, setVisitCode] = useState("9M Well");

  const { data, isLoading, refetch } = trpc.admin.diagnoseVisitTypeConfig.useQuery(
    { visitCode },
    { enabled: false }
  );

  // Query for naming audit
  const { data: auditData, isLoading: auditLoading, refetch: refetchAudit } = trpc.admin.auditDocumentGroupNaming.useQuery(
    undefined,
    { enabled: false }
  );

  // Mutation to fix naming
  const fixNamingMutation = trpc.admin.fixDocumentGroupNaming.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        alert(`Fixed ${data.fixedCount} document group names:\n\n${data.fixes?.join('\n')}`);
        refetchAudit(); // Refresh the audit
      } else {
        alert(`Error: ${data.error}`);
      }
    },
  });

  const handleRun = () => {
    refetch();
  };

  return (
    <div className="container mx-auto py-8 max-w-4xl">
      <Tabs defaultValue="visitType">
        <TabsList className="mb-4">
          <TabsTrigger value="visitType">Visit Type Config</TabsTrigger>
          <TabsTrigger value="naming">Naming Audit</TabsTrigger>
        </TabsList>

        <TabsContent value="visitType">
      <Card>
        <CardHeader>
          <CardTitle>Visit Type Diagnostic</CardTitle>
          <CardDescription>
            Check which document group and language is configured for a visit type
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex gap-4 items-end">
            <div className="flex-1">
              <Label htmlFor="visitCode">Visit Code</Label>
              <Input
                id="visitCode"
                value={visitCode}
                onChange={(e) => setVisitCode(e.target.value)}
                placeholder="e.g., 9M Well"
              />
            </div>
            <Button onClick={handleRun} disabled={isLoading}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Run Diagnostic
            </Button>
          </div>

          {data && (
            <div className="space-y-4">
              {/* Diagnosis Result */}
              <div className={`p-4 rounded-lg border ${
                data.diagnosis?.includes('⚠️')
                  ? 'bg-amber-50 border-amber-200'
                  : 'bg-green-50 border-green-200'
              }`}>
                <div className="flex items-center gap-2">
                  {data.diagnosis?.includes('⚠️')
                    ? <AlertTriangle className="h-5 w-5 text-amber-600" />
                    : <CheckCircle className="h-5 w-5 text-green-600" />
                  }
                  <span className="font-medium">{data.diagnosis}</span>
                </div>
              </div>

              {/* Visit Type Configs */}
              <div>
                <h3 className="font-semibold mb-2">Visit Type Configuration</h3>
                {data.visitTypeConfigs?.length === 0 ? (
                  <p className="text-muted-foreground">No configurations found</p>
                ) : (
                  <div className="border rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-muted">
                        <tr>
                          <th className="p-2 text-left">Visit Code</th>
                          <th className="p-2 text-left">Visit Name</th>
                          <th className="p-2 text-left">Document Group</th>
                          <th className="p-2 text-left">Language</th>
                          <th className="p-2 text-left">Is Consent?</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.visitTypeConfigs?.map((config: any, i: number) => (
                          <tr key={i} className="border-t">
                            <td className="p-2 font-mono">{config.visit_code}</td>
                            <td className="p-2">{config.visit_name}</td>
                            <td className="p-2">{config.doc_group_name || <span className="text-muted-foreground">None</span>}</td>
                            <td className="p-2">
                              {config.doc_group_language ? (
                                <Badge variant={config.doc_group_language === 'es' ? 'destructive' : 'default'}>
                                  {config.doc_group_language === 'es' ? 'Spanish' : 'English'}
                                </Badge>
                              ) : (
                                <span className="text-muted-foreground">-</span>
                              )}
                            </td>
                            <td className="p-2">{config.is_consent_group ? 'Yes' : 'No'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Available Document Groups */}
              <div>
                <h3 className="font-semibold mb-2">All Available Document Groups</h3>
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-muted">
                      <tr>
                        <th className="p-2 text-left">ID</th>
                        <th className="p-2 text-left">Name</th>
                        <th className="p-2 text-left">Language</th>
                        <th className="p-2 text-left">Is Consent?</th>
                        <th className="p-2 text-left">Age Group</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.availableDocumentGroups?.map((group: any, i: number) => (
                        <tr key={i} className="border-t">
                          <td className="p-2">{group.id}</td>
                          <td className="p-2">{group.name}</td>
                          <td className="p-2">
                            <Badge variant={group.language === 'es' ? 'destructive' : 'default'}>
                              {group.language === 'es' ? 'Spanish' : 'English'}
                            </Badge>
                          </td>
                          <td className="p-2">{group.isConsent ? 'Yes' : 'No'}</td>
                          <td className="p-2">{group.ageGroup}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Raw JSON for debugging */}
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">View Raw Data</summary>
                <pre className="mt-2 p-4 bg-muted rounded-lg overflow-auto text-xs">
                  {JSON.stringify(data, null, 2)}
                </pre>
              </details>
            </div>
          )}
        </CardContent>
      </Card>
        </TabsContent>

        <TabsContent value="naming">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Languages className="h-5 w-5" />
                Document Group Naming Audit
              </CardTitle>
              <CardDescription>
                Check for inconsistent naming conventions between English and Spanish document groups
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex gap-2">
                <Button onClick={() => refetchAudit()} disabled={auditLoading}>
                  {auditLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Run Naming Audit
                </Button>
                {auditData?.issues && auditData.issues.length > 0 && (
                  <Button
                    variant="default"
                    onClick={() => {
                      if (confirm(`This will rename ${auditData.issues.length} Spanish document groups to add "(ES)" suffix. Continue?`)) {
                        fixNamingMutation.mutate();
                      }
                    }}
                    disabled={fixNamingMutation.isPending}
                  >
                    {fixNamingMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Fix All ({auditData.issues.length} issues)
                  </Button>
                )}
              </div>

              {auditData && (
                <div className="space-y-6">
                  {/* Summary */}
                  <div className={`p-4 rounded-lg border ${
                    auditData.issues?.length > 0
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-green-50 border-green-200'
                  }`}>
                    <div className="flex items-center gap-2">
                      {auditData.issues?.length > 0
                        ? <AlertTriangle className="h-5 w-5 text-amber-600" />
                        : <CheckCircle className="h-5 w-5 text-green-600" />
                      }
                      <span className="font-medium">
                        {auditData.issues?.length > 0
                          ? `Found ${auditData.issues.length} naming inconsistencies`
                          : 'All document groups follow consistent naming conventions'}
                      </span>
                    </div>
                  </div>

                  {/* Issues List */}
                  {auditData.issues?.length > 0 && (
                    <div>
                      <h3 className="font-semibold mb-2">Issues Found</h3>
                      <div className="space-y-2">
                        {auditData.issues.map((issue: any, i: number) => (
                          <div key={i} className="p-3 border rounded-lg bg-amber-50">
                            <p className="font-medium text-amber-800">{issue.issue}</p>
                            <p className="text-sm text-amber-700 mt-1">
                              <strong>English:</strong> {issue.englishName || 'N/A'} (ID: {issue.englishId || 'N/A'})
                            </p>
                            <p className="text-sm text-amber-700">
                              <strong>Spanish:</strong> {issue.spanishName || 'N/A'} (ID: {issue.spanishId || 'N/A'})
                            </p>
                            {issue.suggestedFix && (
                              <p className="text-sm text-amber-900 mt-2 font-medium">
                                💡 Suggested fix: {issue.suggestedFix}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* All Groups Table */}
                  <div>
                    <h3 className="font-semibold mb-2">All Document Groups</h3>
                    <div className="border rounded-lg overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-muted">
                          <tr>
                            <th className="p-2 text-left">ID</th>
                            <th className="p-2 text-left">Name</th>
                            <th className="p-2 text-left">Language</th>
                            <th className="p-2 text-left">Has Proper Suffix?</th>
                          </tr>
                        </thead>
                        <tbody>
                          {auditData.allGroups?.map((group: any, i: number) => (
                            <tr key={i} className="border-t">
                              <td className="p-2">{group.id}</td>
                              <td className="p-2">{group.name}</td>
                              <td className="p-2">
                                <Badge variant={group.language === 'es' ? 'secondary' : 'default'}>
                                  {group.language === 'es' ? 'Spanish' : 'English'}
                                </Badge>
                              </td>
                              <td className="p-2">
                                {group.language === 'es' ? (
                                  group.name.includes('ES') || group.name.includes('Spanish') || group.name.includes('Español') ? (
                                    <Badge variant="outline" className="bg-green-50 text-green-700">✓ Yes</Badge>
                                  ) : (
                                    <Badge variant="destructive">✗ No - needs ES suffix</Badge>
                                  )
                                ) : (
                                  <Badge variant="outline" className="bg-gray-50">N/A (English)</Badge>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Recommended Naming Convention */}
                  <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                    <h3 className="font-semibold text-blue-800 mb-2">Recommended Naming Convention</h3>
                    <ul className="text-sm text-blue-700 space-y-1">
                      <li>• English groups: <code className="bg-blue-100 px-1 rounded">Group Name</code></li>
                      <li>• Spanish groups: <code className="bg-blue-100 px-1 rounded">Group Name (ES)</code></li>
                      <li>• Example: "9M Well Visit" and "9M Well Visit (ES)"</li>
                    </ul>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
