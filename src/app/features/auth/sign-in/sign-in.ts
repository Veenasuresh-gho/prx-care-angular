import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoginForm } from './components/login-form/login-form';
import { VerifyOtp } from './components/verify-otp/verify-otp';

@Component({
  selector: 'app-sign-in',
  imports: [LoginForm, VerifyOtp],
  templateUrl: './sign-in.html',
})
export class SignIn implements OnInit {

  private route = inject(ActivatedRoute);
  private router = inject(Router);

  showVerifyOtp = false;
  id = '';
  phone = '';

  ngOnInit(): void {

    const search = this.route.snapshot.queryParamMap.get('search');

    if (search) {
      try {
        const searchData = JSON.parse(search);

        sessionStorage.setItem(
          'careSearchResult',
          JSON.stringify(searchData)
        );

        this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { search: null },
          queryParamsHandling: 'merge',
          replaceUrl: true
        });

      } catch (error) {
        console.error('Invalid search information', error);
      }
    }
  }

  handleOtpRequested(data: { id: string; phone: string }): void {
    this.id = data.id;
    this.phone = data.phone;
    this.showVerifyOtp = true;
  }
}