// The "Book a demo" form, built with shadcn/ui's Form (react-hook-form and zod).
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { checkName, checkPhone, cleanName, normalisePhone } from './check.ts';

// The site's security policy forbids generated code, so zod must not try it.
z.config({ jitless: true });

const SEND_FAILED = "We couldn't send that. Please try again in a minute.";

// The backend's address, from <meta name="cort-api"> in demo.html. Same address when the page is served by the bot itself.
function bookingUrl(): string {
  const api = document.querySelector<HTMLMetaElement>('meta[name="cort-api"]')?.content.replace(/\/+$/, '');
  const onApi = api && new URL(api).host === location.host;
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  return (api && !onApi && !local ? api : '') + '/api/book-demo';
}

const schema = z.object({
  name: z.string().superRefine((value, ctx) => {
    const problem = checkName(cleanName(value));
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  }),
  phone: z.string().superRefine((value, ctx) => {
    const problem = checkPhone(value);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  }),
});

type Booking = z.infer<typeof schema>;

export function DemoForm() {
  const form = useForm<Booking>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', phone: '' },
    mode: 'onTouched', // check a field when the visitor leaves it, then as they fix it
  });
  const [thanks, setThanks] = useState('');
  const thanksRef = useRef<HTMLDivElement>(null);
  const sendError = form.formState.errors.root?.message;

  // Move to the thank-you message once it shows, so screen readers read it out.
  useEffect(() => { if (thanks) thanksRef.current?.focus(); }, [thanks]);

  async function onSubmit(values: Booking) {
    const name = cleanName(values.name);
    const phone = normalisePhone(values.phone);
    let problem = SEND_FAILED;
    try {
      const res = await fetch(bookingUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name, phone }),
      });
      if (res.ok) {
        setThanks(`Thanks, ${name.split(' ')[0]}! Check WhatsApp: your first message from Cort is on its way.`);
        return;
      }
      if (res.status === 400 && (res.headers.get('Content-Type') ?? '').includes('application/json')) {
        const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
        if (typeof body?.error === 'string' && body.error.trim()) problem = body.error.trim();
      }
    } catch {
      // network trouble: fall through to the general message
    }
    form.setError('root', { message: problem });
  }

  if (thanks) {
    return (
      <div className="form-card">
        <div ref={thanksRef} className="thanks" tabIndex={-1}>
          <h2>{thanks}</h2>
          <p><a href="index.html">Back to the home page</a></p>
        </div>
      </div>
    );
  }

  return (
    <div className="form-card">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="grid gap-6">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-[0.95rem] font-medium text-foreground">Your name</FormLabel>
                <FormControl>
                  <Input autoComplete="name" maxLength={80} className="h-13 text-lg md:text-lg" {...field} />
                </FormControl>
                <FormMessage className="m-0 font-semibold before:content-['!_']" />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="phone"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-[0.95rem] font-medium text-foreground">Phone number</FormLabel>
                <FormDescription className="m-0">Your WhatsApp number, for example 0803 123 4567</FormDescription>
                <FormControl>
                  <Input type="tel" inputMode="tel" autoComplete="tel" maxLength={20} className="h-13 text-lg md:text-lg" {...field} />
                </FormControl>
                <FormMessage className="m-0 font-semibold before:content-['!_']" />
              </FormItem>
            )}
          />
          <p className="consent m-0">You'll get a welcome message on WhatsApp now, then one free food tip a week. Reply STOP at any time and we delete your number.</p>
          <Button type="submit" size="lg" className="h-14 w-full text-base font-medium" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Sending…' : 'Book my demo'}
          </Button>
          <p role="status" aria-live="polite" className={sendError ? 'form-status is-error m-0' : 'sr-only'}>{sendError}</p>
        </form>
      </Form>
    </div>
  );
}
