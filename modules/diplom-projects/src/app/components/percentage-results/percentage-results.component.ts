import { takeUntil } from 'rxjs/operators'
import {
  Component,
  Input,
  OnChanges,
  OnInit,
  OnDestroy,
  SimpleChanges,
} from '@angular/core'
import { PercentageResultsService } from '../../services/percentage-results.service'
import { interval, Subject, Subscription } from 'rxjs'
import { StudentPercentageResults } from '../../models/student-percentage-results.model'
import { PercentageGraph } from '../../models/percentage-graph.model'
import { PercentageResult } from '../../models/percentage-result.model'
import { DiplomUser } from '../../models/diplom-user.model'
import {
  MatDialog,
  MatOptionSelectionChange,
  MatSnackBar,
} from '@angular/material'
import { EditPercentageDialogComponent } from './edit-percentage-dialog/edit-percentage-dialog.component'
import { TranslatePipe } from 'educats-translate'
import { CoreGroup } from 'src/app/models/core-group.model'
import { ToastrService } from 'ngx-toastr'
import { isLecturerMode } from '../../models/diplom-role'

@Component({
  selector: 'app-percentage-results',
  templateUrl: './percentage-results.component.html',
  styleUrls: ['./percentage-results.component.less'],
})
export class PercentageResultsComponent implements OnInit, OnChanges, OnDestroy {
  @Input() diplomUser: DiplomUser

  private readonly POLLING_INTERVAL = 5000
  private dialogOpen = false
  private pauseUntil = 0
  private pollingSubscription: Subscription
  private readonly destroy$ = new Subject<void>()
  private destroyed = false


  private COUNT = 1000
  private PAGE = 1

  private percentageResults: StudentPercentageResults[]
  public filteredPercentageResults: StudentPercentageResults[]
  public percentageGraphs: PercentageGraph[]
  public groups: string[]
  public themes = [
    {
      name: this.translatePipe.transform(
        'text.diplomProject.head',
        'Руководитель проекта'
      ),
      value: true,
    },
    {
      name: this.translatePipe.transform(
        'text.diplomProject.secretary',
        'Секретарь ГЭК'
      ),
      value: false,
    },
  ]
  public theme = undefined

  private percentageResultsSubscription: Subscription
  private studentItems: StudentPercentageResults[] = []
  public searchString = ''
  private sorting = 'Id'
  private direction = 'asc'
  public selectedGroup: string
  public isLecturer = false

  constructor(
    private percentageResultsService: PercentageResultsService,
    public dialog: MatDialog,
    private toastr: ToastrService,
    public translatePipe: TranslatePipe
  ) {}

  private startPolling() {
    if (this.pollingSubscription) return
    this.pollingSubscription = interval(this.POLLING_INTERVAL)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.dialogOpen || this.dialog.openDialogs.length > 0 || Date.now() < this.pauseUntil) return
        this.retrievePercentageResults(true)
      })
  }

  ngOnDestroy() {
    this.destroyed = true
    this.destroy$.next()
    this.destroy$.complete()
  }

  ngOnInit() {
    this.startPolling()
    this.isLecturer = isLecturerMode(this.diplomUser)
    this.theme = this.isLecturer ? this.themes[0] : this.themes[1]
    this.retrievePercentageResults()
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes.selectedGroup && !changes.selectedGroup.firstChange) {
      this.retrievePercentageResults()
    }
  }

  lecturerStatusChange(event) {
    this.isLecturer = event.value.value
    this.selectedGroup = undefined
    this.theme = this.isLecturer ? this.themes[0] : this.themes[1]
    localStorage.setItem('toggle', event.value.value)
    this.retrievePercentageResults()
  }

  sort(field: string, direction: string) {
  if (!direction) {
    this.sorting = 'Id'
    this.direction = 'asc'
  } else {
    if (field === 'Student') {
      this.sorting = 'Id'
    } else if (field === 'Lecturer') {
      this.sorting = 'Lecturer'
    } else {
      this.sorting = field
    }
    this.direction = direction
  }
  if (this.filteredPercentageResults) {
    this.filteredPercentageResults = this.applySort([...this.filteredPercentageResults])
  }
}

  retrievePercentageResults(silent = false) {
  if (silent && this.percentageResultsSubscription && !this.percentageResultsSubscription.closed) return
  if (this.percentageResultsSubscription) {
    this.percentageResultsSubscription.unsubscribe()
  }
  if (!silent) this.percentageResults = null

  let isSecretaryFilter: boolean
  if (this.diplomUser.IsStudent) {
    isSecretaryFilter = false
  } else {
    isSecretaryFilter = !this.isLecturer
  }

  this.percentageResultsSubscription = this.percentageResultsService
    .getPercentageResults(
      'count=' +
        this.COUNT +
        '&page=' +
        this.PAGE +
        '&filter={"isSecretary":"' +
        isSecretaryFilter +
        '","searchString":"' +
        this.searchString +
        '","studentId":"' +
        (this.diplomUser.IsStudent ? this.diplomUser.UserId : 0) +
        '"}' +
        '&sorting[' +
        this.sorting +
        ']=' +
        this.direction
    )
    .pipe(takeUntil(this.destroy$)).subscribe((res) => {
        if (this.destroyed || (silent && (this.dialogOpen || this.dialog.openDialogs.length > 0))) return
      this.studentItems = res.Students.Items
      this.updateGroupResults(res.PercentageGraphs)

    })
}

applySort(students: StudentPercentageResults[]): StudentPercentageResults[] {
  if (!students) return []
  return students.sort((a, b) => {
    if (this.sorting === 'Lecturer') {
      const lecA = a.Lecturer || null
      const lecB = b.Lecturer || null
      if (!lecA && !lecB) return 0
      if (!lecA) return 1
      if (!lecB) return -1
      return this.direction === 'asc'
        ? lecA.localeCompare(lecB, 'ru', { sensitivity: 'base' })
        : lecB.localeCompare(lecA, 'ru', { sensitivity: 'base' })
    }
    const nameA = a.Name || ''
    const nameB = b.Name || ''

    const getOrder = (name: string): number => {
      if (/^[0-9]/.test(name)) return 0
      if (/^[a-zA-Z]/.test(name)) return 1
      if (/^[а-яёА-ЯЁ]/.test(name)) return 2
      return 3
    }

    const orderA = getOrder(nameA)
    const orderB = getOrder(nameB)

    if (orderA !== orderB) {
      return this.direction === 'asc' ? orderA - orderB : orderB - orderA
    }

    return this.direction === 'asc'
      ? nameA.localeCompare(nameB, 'ru', { sensitivity: 'base' })
      : nameB.localeCompare(nameA, 'ru', { sensitivity: 'base' })
  })
}

  onSearchChange(searchText: string) {
    this.searchString = searchText
    this.updateStats()
  }

  _selectedGroup(event: MatOptionSelectionChange) {
  if (event.isUserInput) {
    this.selectedGroup = event.source.value
    this.sorting = 'Id'
    this.direction = 'asc'

    this.updateGroupResults(this.allPercentageGraphs)
  }
}

  private allPercentageGraphs: PercentageGraph[] = []

  private updateGroupResults(graphs: PercentageGraph[]) {
    this.allPercentageGraphs = graphs
    this.groups = this.studentItems.map((student) => student.Group)
      .filter((name, index, names) => names.indexOf(name) === index)
      .sort((a, b) => a.localeCompare(b))
    if (!this.selectedGroup || !this.groups.includes(this.selectedGroup)) {
      this.selectedGroup = this.groups[0]
    }
    const groupStudent = this.studentItems.find((student) => student.Group === this.selectedGroup)
    const groupId = this.diplomUser.IsStudent
      ? this.diplomUser.StudentGroupId
      : groupStudent ? groupStudent.GroupId : null
    this.percentageGraphs = graphs.filter((graph) =>
      (graph.SelectedGroupsIds || []).includes(groupId)
    )
    const students = this.studentItems.filter((student) => student.GroupId === groupId)
    this.percentageResults = this.assignResults(students, this.percentageGraphs)
    this.filteredPercentageResults = this.applySort([...this.percentageResults])
  }

  updateStats() {
    if (this.percentageResultsSubscription) {
      this.percentageResultsSubscription.unsubscribe()
    }
    this.retrievePercentageResults()
  }

  public getDiplomUser() {
    return this.diplomUser
  }

  assignResults(
    studentPercentageResults: StudentPercentageResults[],
    percentageGraphs: PercentageGraph[]
  ): StudentPercentageResults[] {
    return studentPercentageResults.map((item) => {
      const student = { ...item }
      const results: PercentageResult[] = []
      for (const percentageGraph of percentageGraphs) {
        const result = student.PercentageResults.find(
          (pr) => pr.PercentageGraphId === percentageGraph.Id
        )
        if (result != null) {
          results.push({ ...result, Mark: result.Mark == null ? '' : result.Mark })
        } else {
          // @ts-ignore
          const pr: PercentageResult = {
            StudentId: student.Id,
            PercentageGraphId: percentageGraph.Id,
            Mark: '',
          }
          results.push(pr)
        }
      }
      student.PercentageResults = results
      if (student.Mark == null) {
        student.Mark = ''
      }
      return student
    })
  }

  setResult(pr: PercentageResult, student: StudentPercentageResults) {
    const dialogRef = this.dialog.open(EditPercentageDialogComponent, {
      autoFocus: false,
      height: '100%',
      width: '600px',
      data: {
        mark: pr.Mark !== '-' ? pr.Mark : null,
        min: 0,
        max: 100,
        regex: '^[0-9]*$',
        errorMsg: this.translatePipe.transform(
          'text.diplomProject.percentageControl',
          'Введите число от 0 до 100'
        ),
        label: this.translatePipe.transform(
          'text.diplomProject.percentageResult',
          'Результат процентовки'
        ),
        symbol: '%',
        lecturer: student.Lecturer,
        comment: pr.Comment,
        showForStudent: pr.ShowForStudent,
        expected: this.percentageGraphs.find(
          (pg) => pg.Id === pr.PercentageGraphId
        ).Percentage,
      },
    })

    dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe((result) => {
      this.dialogOpen = false
      this.pauseUntil = Date.now() + this.POLLING_INTERVAL
      if (
        result != null &&
        result.mark != null &&
        !(result.mark === '' && pr.Id == null)
      ) {
        if (pr.Id == null) {
          this.percentageResultsService
            .setPercentage(
              pr.StudentId,
              pr.PercentageGraphId,
              result.mark,
              result.comment,
              result.showForStudent
            )
            .pipe(takeUntil(this.destroy$)).subscribe(() => {
              this.retrievePercentageResults()
              this.addFlashMessage(
                this.translatePipe.transform(
                  'text.diplomProject.percentagesAlert',
                  'Процент успешно сохранен'
                )
              )
            })
        } else {
          this.percentageResultsService
            .editPercentage(
              pr.Id,
              pr.StudentId,
              pr.PercentageGraphId,
              result.mark,
              result.comment,
              result.showForStudent
            )
            .pipe(takeUntil(this.destroy$)).subscribe(() => {
              this.retrievePercentageResults()
              this.addFlashMessage(
                this.translatePipe.transform(
                  'text.diplomProject.percentagesEditAlert',
                  'Процент успешно изменен'
                )
              )
            })
        }
      }
    })
  }

  setMark(student: StudentPercentageResults) {
    const dialogRef = this.dialog.open(EditPercentageDialogComponent, {
      autoFocus: false,
      height: '100%',
      width: '600px',
      data: {
        mark: student.Mark !== '' ? student.Mark : null,
        min: 1,
        max: 10,
        regex: '^[0-9]*$',
        errorMsg: this.translatePipe.transform(
          'text.diplomProject.estimationControl',
          'Введите число от 0 до 10'
        ),
        label: this.translatePipe.transform('mark', 'Выставление оценки'),
        notEmpty: true,
        total: true,
        lecturer: student.Lecturer,
        date: student.MarkDate,
        comment: student.Comment,
        showForStudent: student.ShowForStudent,
      },
    })

    dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe((result) => {
      this.dialogOpen = false
      this.pauseUntil = Date.now() + this.POLLING_INTERVAL
      if (result != null && result.mark != null && result.mark !== '') {
        const date = new Date(result.date)
        date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
        const dateString =
          (date.getDay() < 10 ? '0' : '') +
          date.getDay() +
          '.' +
          (date.getMonth() < 10 ? '0' : '') +
          date.getMonth() +
          '.' +
          date.getFullYear()
        this.percentageResultsService
          .setMark(
            student.AssignedDiplomProjectId,
            result.mark,
            student.Lecturer,
            result.comment,
            dateString,
            result.showForStudent
          )
          .pipe(takeUntil(this.destroy$)).subscribe(() => {
            this.retrievePercentageResults()
            this.addFlashMessage(
              this.translatePipe.transform(
                'text.diplomProject.estimationAlert',
                'Оценка успешно сохранена'
              )
            )
          })
      }
    })
  }

  getExcelFile() {
    location.href =
      location.origin +
      '/api/DpStatistic?count=1000' +
      '&page=1&filter=' +
      '{"group":"' +
      this.selectedGroup +
      '"}'
  }

  downloadArchive() {
    location.href = location.origin + '/api/DpTaskSheetDownload'
  }

  addFlashMessage(msg: string) {
    this.toastr.success(msg)
  }
}
