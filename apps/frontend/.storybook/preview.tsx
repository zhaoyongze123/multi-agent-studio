import type { Preview } from '@storybook/react-vite';
import { Toaster } from 'sonner';
import { TooltipProvider } from '../src/components/ui/tooltip.tsx';
import '../src/index.css';

const preview: Preview = {
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="min-h-[120px] bg-[var(--background)] p-4 text-[var(--foreground)]">
          <Story />
        </div>
        <Toaster position="top-right" richColors />
      </TooltipProvider>
    ),
  ],
};

export default preview;
