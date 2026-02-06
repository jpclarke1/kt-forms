import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useMemo } from "react";

export function usePermissions() {
  const { user } = useAuth();
  const { data: myPermissions, isLoading } = trpc.userManagement.myPermissions.useQuery();

  const permissions = useMemo(() => {
    return myPermissions?.permissions || [];
  }, [myPermissions]);

  const role = myPermissions?.role;

  // Check if user has legacy admin role - ONLY use as fallback when new permission system isn't configured
  // If the user has a role from the new system (myPermissions.role is set), ignore the legacy field
  const hasNewRoleSystem = Boolean(role);
  const isLegacyAdmin = !hasNewRoleSystem && user?.role === 'admin';

  const hasPermission = (permissionCode: string): boolean => {
    // If still loading, assume no permission (will update when loaded)
    // Exception: legacy admin gets all permissions while loading (for backwards compat)
    if (isLoading) {
      return isLegacyAdmin;
    }
    // Legacy admin fallback only when new permission system isn't configured
    if (isLegacyAdmin && permissions.length === 0) {
      return true;
    }
    return permissions.includes(permissionCode);
  };

  const hasAnyPermission = (permissionCodes: string[]): boolean => {
    if (isLoading) {
      return isLegacyAdmin;
    }
    // Legacy admin fallback only when new permission system isn't configured
    if (isLegacyAdmin && permissions.length === 0) {
      return true;
    }
    return permissionCodes.some(code => permissions.includes(code));
  };

  const hasAllPermissions = (permissionCodes: string[]): boolean => {
    if (isLoading) {
      return isLegacyAdmin;
    }
    // Legacy admin fallback only when new permission system isn't configured
    if (isLegacyAdmin && permissions.length === 0) {
      return true;
    }
    return permissionCodes.every(code => permissions.includes(code));
  };

  // Check if user is admin (has admin-level permissions)
  // Legacy admin check is ONLY used when new permission system isn't configured
  const isAdmin = useMemo(() => {
    if (isLoading) return isLegacyAdmin;
    // If using new permission system, check for admin permissions
    if (hasNewRoleSystem) {
      return permissions.includes('roles.manage') || permissions.includes('users.manage');
    }
    // Legacy fallback
    return isLegacyAdmin;
  }, [permissions, isLegacyAdmin, hasNewRoleSystem, isLoading]);
  
  // Check specific feature access
  const canAccessSettings = hasAnyPermission(['settings.view', 'settings.visit_types', 'settings.locations', 'settings.integrations']);
  const canManageDocuments = hasAnyPermission(['documents.upload', 'documents.edit', 'documents.delete']);
  const canManageFormPackets = hasAnyPermission(['form_packets.create', 'form_packets.edit', 'form_packets.delete']);
  const canManagePatients = hasAnyPermission(['patients.create', 'patients.edit', 'patients.delete', 'patients.archive']);
  const canSendForms = hasPermission('forms.send');
  const canViewForms = hasPermission('forms.view');
  const canManageUsers = hasPermission('users.manage');
  const canManageRoles = hasPermission('roles.manage');
  
  return {
    permissions,
    role,
    isLoading,
    hasPermission,
    hasAnyPermission,
    hasAllPermissions,
    isAdmin,
    // Feature-specific checks
    canAccessSettings,
    canManageDocuments,
    canManageFormPackets,
    canManagePatients,
    canSendForms,
    canViewForms,
    canManageUsers,
    canManageRoles,
  };
}
