import { Injectable } from '@angular/core'
import { HttpClient, HttpParams } from '@angular/common/http'
import { Observable, of } from 'rxjs'
import { catchError } from 'rxjs/operators'

@Injectable({ providedIn: 'root' })
export class ConvertedPdfService {
  constructor(private http: HttpClient) {}

  isTruncated(filePath: string): Observable<boolean> {
    if (!filePath || !filePath.toLowerCase().endsWith('.pdf')) {
      return of(false)
    }

    const params = new HttpParams().set('truncatedPdfFileName', filePath)
    return this.http
      .get<boolean>('/api/Upload', { params })
      .pipe(catchError(() => of(false)))
  }
}
