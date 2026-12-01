export const APP_NAV_ITEMS = [
  { to: '/', label: 'Dashboard', iconKey: 'dashboard', roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'] },
  { to: '/collect', label: 'Toll Collection', iconKey: 'collect', roles: ['ADMIN', 'TOLL_OPERATOR'] },
  { to: '/vehicles', label: 'Vehicles & FASTag', iconKey: 'vehicles', roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'] },
  { to: '/rates', label: 'Toll Rates', iconKey: 'rates', roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'] },
  { to: '/lanes', label: 'Toll Lanes', iconKey: 'lanes', roles: ['ADMIN', 'TOLL_OPERATOR'] },
  { to: '/transactions', label: 'Transactions', iconKey: 'transactions', roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'] },
  { to: '/alerts', label: 'Alerts Center', iconKey: 'alerts', roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'], badge: true },
  { to: '/reports', label: 'Reports & Export', iconKey: 'reports', roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'] },
  { to: '/simulation', label: 'Live Simulation', iconKey: 'simulation', roles: ['ADMIN', 'TOLL_OPERATOR'] },
  { to: '/anpr-rfid', label: 'ANPR & RFID Demo', iconKey: 'anpr', roles: ['ADMIN', 'TOLL_OPERATOR'] },
  { to: '/users', label: 'User Management', iconKey: 'users', roles: ['ADMIN'] },
  { to: '/audit-logs', label: 'Audit Logs', iconKey: 'audit', roles: ['ADMIN', 'ACCOUNTANT'] },
  { to: '/settings', label: 'System Settings', iconKey: 'settings', roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'] },
];

export function getVisibleNavItems(role) {
  if (!role) return [];
  return APP_NAV_ITEMS.filter((item) => item.roles.includes(role));
}
