import {
  ChangeDetectorRef,
  Component,
  inject,
  OnInit
} from '@angular/core';

import { Search } from './search/search';
import { DoctorList } from './doctor-list/doctor-list';
import { GHOService } from '../../services/gho.service';

@Component({
  selector: 'app-schedule-appointment',
  imports: [Search, DoctorList],
  templateUrl: './schedule-appointment.html',
})
export class ScheduleAppointment implements OnInit {

  searchTerm = '';
  searchResults: any[] = [];

  searchData: any = null;

  private srv = inject(GHOService);
  private cdr = inject(ChangeDetectorRef);

  ngOnInit(): void {

    const storedSearch = sessionStorage.getItem('careSearchResult');

    if (!storedSearch) {
      return;
    }

    try {

      this.searchData = JSON.parse(storedSearch);
      if (this.searchData.location) {
        localStorage.setItem(
          'navbar-location',
          JSON.stringify({
            place: this.searchData.location.city,
            district: this.searchData.location.district,
            city: this.searchData.location.city,
            state: this.searchData.location.state,
            country: this.searchData.location.country,
            latitude: this.searchData.location.latitude,
            longitude: this.searchData.location.longitude
          })
        );
      }

      if (this.searchData.speciality) {
        this.searchTerm =
          this.searchData.speciality.SpecialtyName;
        this.onSearchChange(this.searchTerm);
      }

      else if (this.searchData.doctor) {
        this.searchTerm =
          this.searchData.doctor.Name;
        this.onSearchChange(this.searchTerm);
      }

      sessionStorage.removeItem('careSearchResult');

    } catch (error) {
      console.error('Unable to restore search data:', error);
    }
  }

  onSearchChange(value: string): void {

    this.searchTerm = value;

    let place = '';

    try {
      const locationData = localStorage.getItem('navbar-location');
      const location = locationData ? JSON.parse(locationData) : null;

      place = location?.place ||
        location?.district ||
        location?.city || '';

    } catch {
      place = '';
    }

    const tv = [
      {
        T: 'dk1',
        V: this.searchTerm,
      },
      {
        T: 'dk2',
        V: place,
      },
      {
        T: 'c10',
        V: '10',
      },
    ];

    this.srv.getdata('care', tv).subscribe({

      next: (res) => {

        if (res.Status === 1) {
          this.searchResults = res.Data[0] || [];
          this.cdr.detectChanges();
        }

      },

      error: (error) => {
        console.error('Error fetching doctors:', error);
      },

    });
  }
}