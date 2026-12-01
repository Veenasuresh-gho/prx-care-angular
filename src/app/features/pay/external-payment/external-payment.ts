import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { GHOService } from '../../../services/gho.service';
import { environment } from '../../../../enviornments/environment';

declare global {
  interface Window {
    Razorpay: any;
  }
}

type NotificationType = 'success' | 'error';

interface PaymentRequestDetails {
  message: string;
  patImg: string;
  drImg: string;
  apptId: number | string;
  billingId: number | string;
  amount: number;
}

const RAZORPAY_KEY = environment.razorpay;

@Component({
  selector: 'app-external-payment',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './external-payment.html',
  styleUrls: ['./external-payment.css']
})
export class ExternalPayment implements OnInit {
  private readonly srv = inject(GHOService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  private paymentRequestId = '';

  // State (signals so the view always updates, even zoneless)
  readonly details = signal<PaymentRequestDetails | null>(null);
  readonly isFetching = signal(true);
  readonly isPaying = signal(false);
  readonly notification = signal('');
  readonly notificationType = signal<NotificationType>('success');

  /** Message HTML with image placeholders replaced and <link> tags removed. */
  readonly paymentMessage = computed(() => {
    const d = this.details();
    if (!d?.message) return '';

    return d.message
      .replace(/<link[^>]*>/gi, '') // Angular strips these anyway; load Font Awesome globally
      .replaceAll('src="patImg"', `class="avatar-img" src="${d.patImg}"`)
      .replaceAll('src="drImg"', `class="avatar-img" src="${d.drImg}"`)
      .replaceAll(
        'src="https://www.globalhealthopinion.com',
        'class="logo-img" src="https://www.globalhealthopinion.com'
      );
  });

  ngOnInit(): void {
    this.paymentRequestId = this.route.snapshot.paramMap.get('id') ?? '';

    if (!this.paymentRequestId) {
      this.isFetching.set(false);
      this.showNotification('Invalid payment link.', 'error');
      return;
    }

    this.fetchPaymentRequest();
  }

  // --------------------------------------------------
  // 1. Fetch payment request
  // --------------------------------------------------
  private fetchPaymentRequest(): void {
    this.isFetching.set(true);

    const tags = [
      { T: 'dk1', V: this.paymentRequestId },
      { T: 'c10', V: '99' }
    ];

    this.srv
      .getdata('patientpaymentrequest', tags)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r: any) => {
          this.isFetching.set(false);

          if (r?.Status !== 1 || !r?.Data) {
            this.showNotification(r?.Message || 'Unable to fetch payment details.', 'error');
            return;
          }

          // Data comes back nested: Data[0][0]
          let raw = r.Data;
          while (Array.isArray(raw)) raw = raw[0];

          if (!raw?.Msg) {
            this.showNotification('Payment request message not found.', 'error');
            return;
          }

          this.details.set({
            message: raw.Msg,
            patImg: raw.patImg || '',
            drImg: raw.drImg || '',
            apptId: raw.AppointmentID,
            billingId: raw.BillingID || raw.billingId || 0,
            amount: this.extractAmount(raw.Msg)
          });
        },
        error: (err: any) => {
          console.error('Payment request error:', err);
          this.isFetching.set(false);
          this.showNotification('Unable to load payment details.', 'error');
        }
      });
  }

  // --------------------------------------------------
  // 2. Extract amount from HTML message
  // --------------------------------------------------
  private extractAmount(message: string): number {
    const match = message.match(/Amount\s*Due\s*:\s*([\d,]+(?:\.\d{1,2})?)/i);
    return match ? Number(match[1].replace(/,/g, '')) : 0;
  }

  // --------------------------------------------------
  // 3. Load Razorpay script
  // --------------------------------------------------
  private loadRazorpay(): Promise<boolean> {
    return new Promise((resolve) => {
      if (window.Razorpay) {
        resolve(true);
        return;
      }

      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }

  // --------------------------------------------------
  // 4. Handle payment
  // --------------------------------------------------
  async handlePayment(): Promise<void> {
    const details = this.details();
    if (!details || this.isPaying()) return;

    this.isPaying.set(true);

    const loaded = await this.loadRazorpay();
    if (!loaded) {
      this.isPaying.set(false);
      this.showNotification('Unable to load Razorpay. Please try again.', 'error');
      return;
    }

    const tags = [
      { T: 'dk1', V: String(details.apptId) },
      { T: 'dk2', V: String(details.billingId || '0') },
      { T: 'c9', V: 'PRX' },
      { T: 'c10', V: '4' }
    ];

    this.srv
      .getdata('patientbillings', tags)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r: any) => {
          this.isPaying.set(false);
          console.log('Patient billing response:', r);

          if (r?.Status !== 1) {
            this.showNotification(r?.Message || 'Unable to create payment order.', 'error');
            return;
          }

          const res = Array.isArray(r.Data) ? r.Data[0] : r.Data;

          if (!res?.razorpayOrderId) {
            console.error('Invalid Razorpay response:', r);
            this.showNotification('Razorpay order ID was not returned.', 'error');
            return;
          }

          this.openRazorpay(res, details);
        },
        error: (err: any) => {
          console.error('Patient billing error:', err);
          this.isPaying.set(false);
          this.showNotification('Unable to process payment.', 'error');
        }
      });
  }

  private openRazorpay(res: any, details: PaymentRequestDetails): void {
    const key = res.razorpayKey || res.key || res.keyId || RAZORPAY_KEY;

    if (!key || key === environment.razorpay) {
      console.error('Razorpay key is not configured. Response was:', res);
      this.showNotification('Payment gateway key is not configured.', 'error');
      return;
    }

    const options: any = {
      key,
      order_id: res.razorpayOrderId,
      currency: res.currency || 'INR',
      name: 'PRx Care',
      description: 'Appointment Payment',
      prefill: {
        email: res.email,
        contact: res.phone
      },
      handler: (response: any) => {
        console.log('Payment response:', response);
        this.showNotification('Payment Successful', 'success');
      },
      modal: {
        ondismiss: () => this.showNotification('Payment Cancelled', 'error')
      }
    };
    if (res.amount) {
      options.amount = Number(res.amount);
    }
    try {
      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp: any) => {
        console.error('Payment failed:', resp?.error);
        this.showNotification(resp?.error?.description || 'Payment failed.', 'error');
      });

      rzp.open();
    } catch (e) {
      console.error('Unable to open Razorpay:', e);
      this.showNotification('Unable to open payment window.', 'error');
    }
  }

  private showNotification(message: string, type: NotificationType): void {
    this.notification.set(message);
    this.notificationType.set(type);
  }

  closeNotification(): void {
    this.notification.set('');
  }
}