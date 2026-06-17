import { useParams } from "wouter";
import { useState } from "react";
import { CheckCircle, AlertCircle, Loader2, FileSignature, User, DollarSign, Phone, Mail, MapPin, Search, Home, Calendar, Building2, Globe, SendHorizonal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useGetAcceptanceRequestByToken,
  getGetAcceptanceRequestByTokenQueryKey,
  useAcceptReferral,
} from "@workspace/api-client-react";

const acceptanceSchema = z.object({
  agentSignature: z.string().min(2, "Please type your full name to sign"),
});

type AcceptanceData = z.infer<typeof acceptanceSchema>;

function fmtCurrency(n: number | null | undefined): string {
  if (n == null) return "";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

function fmtDate(d: Date): string {
  return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

export default function AgentAcceptanceForm() {
  const params = useParams<{ token: string }>();
  const token = params.token ?? "";
  const [accepted, setAccepted] = useState(false);

  const { data: request, isLoading, error } = useGetAcceptanceRequestByToken(token, {
    query: { queryKey: getGetAcceptanceRequestByTokenQueryKey(token), enabled: !!token },
  });

  const acceptReferral = useAcceptReferral();

  const form = useForm<AcceptanceData>({
    resolver: zodResolver(acceptanceSchema),
    defaultValues: { agentSignature: "" },
  });

  function onSubmit(data: AcceptanceData) {
    acceptReferral.mutate({ token, data }, {
      onSuccess: () => setAccepted(true),
    });
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !request) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-8 pb-8 text-center">
            <AlertCircle className="w-10 h-10 text-destructive mx-auto mb-3" />
            <h2 className="text-lg font-bold text-foreground mb-2">Link Not Found</h2>
            <p className="text-sm text-muted-foreground">
              This acceptance link is invalid or has expired. Contact your manager for a new link.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const tenureMonths = request.tenureMonths ?? 24;
  const expiryDate = fmtDate(addMonths(new Date(), tenureMonths));

  if (accepted || request.alreadyAccepted) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-10 pb-10 text-center">
            <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-foreground mb-2">
              {accepted ? "Referral Accepted!" : "Already Accepted"}
            </h2>
            <p className="text-sm text-muted-foreground max-w-xs mx-auto">
              {accepted
                ? "Thank you! You will receive a confirmation text with the full referral details shortly."
                : "This referral has already been accepted."}
            </p>
            <div className="mt-6 p-3 bg-muted/50 rounded-lg text-left space-y-1">
              <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Referral</p>
              <p className="text-sm font-medium text-foreground">{request.referralTitle}</p>
              {request.clientName && (
                <p className="text-xs text-muted-foreground">Client: {request.clientName}</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="bg-sidebar border-b border-sidebar-border px-6 py-4">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary">
            <FileSignature className="w-4 h-4 text-primary-foreground" />
          </div>
          <div>
            <p className="text-sm font-bold text-sidebar-foreground">Tomlinson Leads</p>
            <p className="text-xs text-sidebar-foreground/50">Lead Acceptance Agreement</p>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        {/* Agent + Referral */}
        <Card>
          <CardContent className="pt-5 pb-5">
            <div className="flex items-center gap-2 mb-3">
              <User className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-semibold text-foreground">{request.agentName}</span>
            </div>
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Referral</p>
            <p className="text-sm font-medium text-foreground">{request.referralTitle}</p>
          </CardContent>
        </Card>

        {/* Referral Source */}
        {request.referralSourceName && (
          <Card>
            <CardHeader className="pb-2 pt-4">
              <CardTitle className="text-sm font-semibold">Referral Source</CardTitle>
            </CardHeader>
            <CardContent className="pb-4 space-y-2">
              <div className="flex items-center gap-2 text-sm">
                <Building2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span className="font-medium">{request.referralSourceName}</span>
                {request.referralSourceType && (
                  <span className="text-xs text-muted-foreground capitalize">({request.referralSourceType})</span>
                )}
              </div>
              {request.referralSourceWebsite && (
                <div className="flex items-center gap-2 text-sm">
                  <Globe className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  <a
                    href={request.referralSourceWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline underline-offset-2 text-xs"
                  >
                    {request.referralSourceWebsite}
                  </a>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Client Details */}
        <Card>
          <CardHeader className="pb-2 pt-4">
            <CardTitle className="text-sm font-semibold">Client Information</CardTitle>
          </CardHeader>
          <CardContent className="pb-4 space-y-2">
            {request.clientName && (
              <div className="flex items-center gap-2 text-sm">
                <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span className="font-medium">{request.clientName}</span>
                {request.clientType && (
                  <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium border capitalize ${request.clientType === "buyer" ? "bg-purple-50 text-purple-700 border-purple-200" : "bg-orange-50 text-orange-700 border-orange-200"}`}>
                    {request.clientType === "buyer" ? <Search className="w-3 h-3" /> : <Home className="w-3 h-3" />}
                    {request.clientType}
                  </span>
                )}
              </div>
            )}
            {request.clientPhone && (
              <div className="flex items-center gap-2 text-sm">
                <Phone className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span>{request.clientPhone}</span>
              </div>
            )}
            {request.clientEmail && (
              <div className="flex items-center gap-2 text-sm">
                <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span>{request.clientEmail}</span>
              </div>
            )}
            {request.propertyAddress && (
              <div className="flex items-center gap-2 text-sm">
                <MapPin className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span>{request.propertyAddress}</span>
              </div>
            )}
            {request.desiredArea && (
              <div className="flex items-center gap-2 text-sm">
                <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span>Looking in: {request.desiredArea}</span>
              </div>
            )}
            {(request.priceRangeMin || request.priceRangeMax) && (
              <div className="flex items-center gap-2 text-sm">
                <DollarSign className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span>
                  Price range:{" "}
                  {request.priceRangeMin ? fmtCurrency(request.priceRangeMin) : "?"}
                  {" – "}
                  {request.priceRangeMax ? fmtCurrency(request.priceRangeMax) : "?"}
                </span>
              </div>
            )}
            {!request.clientName && !request.clientPhone && !request.clientEmail && (
              <p className="text-sm text-muted-foreground">Client details will be shared upon acceptance.</p>
            )}
          </CardContent>
        </Card>

        {/* Fee & Tenure */}
        <Card>
          <CardHeader className="pb-2 pt-4">
            <CardTitle className="text-sm font-semibold">Fee & Agreement Terms</CardTitle>
          </CardHeader>
          <CardContent className="pb-4 space-y-3">
            {/* Percentage breakdown — shown when at least one percent is set */}
            {request.feePercentTotal != null && request.feePercentTotal > 0 && (
              <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-sm">
                <p className="text-xs font-semibold text-blue-700 uppercase tracking-wider mb-2">Total Referral Fee</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {request.referralFeePercent != null && request.referralFeePercent > 0 && (
                    <span className="inline-flex items-center gap-1 font-medium text-blue-900">
                      <DollarSign className="w-3.5 h-3.5" />
                      Referral fee: {request.referralFeePercent}%
                    </span>
                  )}
                  {request.referralFeePercent2 != null && request.referralFeePercent2 > 0 && (
                    <>
                      <span className="text-blue-400">+</span>
                      <span className="font-medium text-blue-900">{request.referralFeePercent2}%</span>
                    </>
                  )}
                  {request.referralFeePercent3 != null && request.referralFeePercent3 > 0 && (
                    <>
                      <span className="text-blue-400">+</span>
                      <span className="font-medium text-blue-900">{request.referralFeePercent3}%</span>
                    </>
                  )}
                  {request.upchargePercent != null && request.upchargePercent > 0 && (
                    <>
                      <span className="text-blue-400">+</span>
                      <span className="font-medium text-blue-900">upcharge: {request.upchargePercent}%</span>
                    </>
                  )}
                  <span className="text-blue-400">=</span>
                  <span className="text-lg font-bold text-blue-900">{request.feePercentTotal}%</span>
                </div>
              </div>
            )}

            {(request.fees && request.fees.length > 0) ? (
              <div className="rounded-lg border border-border overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/50 border-b border-border">
                      <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Fee Type</th>
                      <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Payable To</th>
                      <th className="text-right px-3 py-2 text-xs font-semibold text-muted-foreground">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {request.fees.map((fee) => (
                      <tr key={fee.id}>
                        <td className="px-3 py-2 text-foreground capitalize">{fee.type.replace(/_/g, " ")}</td>
                        <td className="px-3 py-2 text-muted-foreground">{fee.payableTo ?? "—"}</td>
                        <td className="px-3 py-2 text-right font-medium text-foreground">{fmtCurrency(fee.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                  {(request.fees.length > 1 || request.feeTotal != null) && (
                    <tfoot>
                      <tr className="border-t-2 border-border bg-muted/30">
                        <td className="px-3 py-2 text-xs font-semibold text-foreground" colSpan={2}>Total</td>
                        <td className="px-3 py-2 text-right text-sm font-bold text-foreground">
                          {fmtCurrency(request.feeTotal ?? 0)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <DollarSign className="w-3.5 h-3.5 shrink-0" />
                <span>Fee details to be confirmed separately.</span>
              </div>
            )}
            <div className="flex items-center gap-2 text-sm">
              <Calendar className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span>
                Tenure: <span className="font-semibold text-foreground">{tenureMonths} months from acceptance</span>
              </span>
            </div>
            <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 leading-relaxed">
              By signing below, you agree to accept this referral and work with the client for the duration of the tenure period ({tenureMonths} months). The referral fee is payable upon successful closing.
            </div>
          </CardContent>
        </Card>

        {/* Signature Form */}
        <Card>
          <CardHeader className="pb-2 pt-4">
            <CardTitle className="text-sm font-semibold">Electronic Signature</CardTitle>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField control={form.control} name="agentSignature" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-sm font-semibold">
                      Type your full name to sign <span className="text-destructive">*</span>
                    </FormLabel>
                    <FormDescription className="text-xs">
                      Typing your name below constitutes your electronic signature and confirms your acceptance of this referral.
                    </FormDescription>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder={request.agentName ?? "Your full name"}
                        className="font-medium"
                        data-testid="input-agent-signature"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />

                {acceptReferral.isError && (
                  <div className="flex items-center gap-2 p-3 bg-destructive/10 rounded-lg text-sm text-destructive">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>Something went wrong. Please try again.</span>
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  size="lg"
                  disabled={acceptReferral.isPending}
                  data-testid="button-accept-referral"
                >
                  {acceptReferral.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Accepting...
                    </>
                  ) : (
                    "Accept Referral"
                  )}
                </Button>
              </form>
            </Form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground pb-4">
          Powered by Tomlinson Leads · Your information is kept confidential
        </p>
      </div>
    </div>
  );
}
