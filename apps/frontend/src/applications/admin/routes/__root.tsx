import { createRootRoute, Outlet } from '@tanstack/react-router';
import { ThemeProvider } from '../upstream/context/theme-provider';

export const Route = createRootRoute({
  component: () => (
    <ThemeProvider defaultTheme="light">
      <Outlet />
    </ThemeProvider>
  ),
});
