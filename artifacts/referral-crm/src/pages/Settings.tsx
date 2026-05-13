import { Settings as SettingsIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function Settings() {
  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Manage your account and preferences</p>
      </div>
      <Card>
        <CardContent className="py-12 text-center">
          <SettingsIcon className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
          <p className="text-sm font-medium text-foreground">Settings coming soon</p>
          <p className="text-xs text-muted-foreground mt-1">Account preferences and configuration will appear here</p>
        </CardContent>
      </Card>
    </div>
  );
}
