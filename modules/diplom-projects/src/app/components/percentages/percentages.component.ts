import { takeUntil } from 'rxjs/operators'
import { interval, Subject, Subscription } from 'rxjs'
import { Component, Input, OnInit, OnDestroy } from '@angular/core'
import { Percentage } from '../../models/percentage.model'
import { PercentagesService } from '../../services/percentages.service'
import { DiplomUser } from '../../models/diplom-user.model'
import { MatDialog } from '@angular/material'
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component'
import { AddStageDialogComponent } from './add-stage-dialog/add-stage-dialog.component'
import { TranslatePipe } from 'educats-translate'
import { ToastrService } from 'ngx-toastr'
import { isLecturerMode } from '../../models/diplom-role'

@Component({
  selector: 'app-percentages',
  templateUrl: './percentages.component.html',
  styleUrls: ['./percentages.component.less'],
})
export class PercentagesComponent implements OnInit, OnDestroy {
  @Input() diplomUser: DiplomUser

  private readonly POLLING_INTERVAL = 5000
  private dialogOpen = false
  private pauseUntil = 0
  private pollingSubscription: Subscription
  private readonly destroy$ = new Subject<void>()
  private destroyed = false


  public isLecturer = false
  public selectedGroupId: number = null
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

  public groups: { id: number; name: string }[] = []
  public selectedGroup: { id: number; name: string } = null

  private COUNT = 1000
  private PAGE = 1

  public percentages: Percentage[]

  constructor(
    private percentagesService: PercentagesService,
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
        this.retrievePercentages(true)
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
    this.loadGroups()
  }

  loadGroups() {
    this.groups = (this.diplomUser.LecturerGroups || [])
      .map((group) => ({ id: group.Id, name: group.Name.trim() }))
      .sort((a, b) => a.name.localeCompare(b.name))
    this.selectedGroup = this.isLecturer && this.groups.length > 0
      ? this.groups[0] : null
    this.selectedGroupId = this.selectedGroup ? this.selectedGroup.id : null
    this.retrievePercentages()
  }

  retrievePercentages(silent = false) {
    const groupId = this.selectedGroupId
    const lecturerMode = this.isLecturer
    const params = {
      count: this.COUNT,
      page: this.PAGE,
      filter: JSON.stringify({
        isSecretary: !!this.diplomUser.IsSecretary && !lecturerMode,
        groupId: lecturerMode ? groupId || 0 : 0,
      }),
    }

    this.percentagesService.getPercentages(params)
      .pipe(takeUntil(this.destroy$)).subscribe((res) => {
        if (this.destroyed || lecturerMode !== this.isLecturer ||
            groupId !== this.selectedGroupId ||
            (silent && (this.dialogOpen || this.dialog.openDialogs.length > 0))) return
        const groupIds = this.diplomUser.IsStudent
          ? [this.diplomUser.StudentGroupId]
          : lecturerMode
            ? (groupId ? [groupId] : [])
            : this.diplomUser.SelectedGroupIds || []
        this.percentages = res.Items.filter((item: Percentage) =>
          (item.SelectedGroupsIds || []).some((id) => groupIds.includes(id))
        )
      })
  }

  onGroupChange(group: { id: number; name: string }) {
    this.selectedGroup = group
    this.selectedGroupId = group.id
    this.retrievePercentages()
  }

  compareGroups(
    a: { id: number; name: string },
    b: { id: number; name: string }
  ): boolean {
    return a && b ? a.id === b.id : a === b
  }

  lecturerStatusChange(event) {
    this.isLecturer = event.value.value
    this.selectedGroup = null
    this.selectedGroupId = null
    this.groups = []
    localStorage.setItem('toggle', event.value.value)
    this.theme = this.isLecturer ? this.themes[0] : this.themes[1]
    this.loadGroups()
  }

  public getDiplomUser() {
    return this.diplomUser
  }

  addStage() {
    const dialogRef = this.dialog.open(AddStageDialogComponent, {
      autoFocus: false,
      height: '100%',
      width: '600px',
      data: {
        title: this.translatePipe.transform(
          'text.diplomProject.addedStage',
          'Добавление этапа процентовки'
        ),
        selectedGroupsIds: this.diplomUser.SelectedGroupIds,
      },
    })

    dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe((result) => {
      this.dialogOpen = false
      this.pauseUntil = Date.now() + this.POLLING_INTERVAL
      if (result != null) {
        const date = new Date(result.date)
        date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
        this.percentagesService
          .editStage(
            null,
            date.toISOString(),
            result.name,
            result.percentage,
            result.selectedGroupsIds
          )
          .pipe(takeUntil(this.destroy$)).subscribe(
            () => {
              this.retrievePercentages()
              this.addFlashMessage(
                this.translatePipe.transform(
                  'text.diplomProject.chartSave',
                  'График успешно сохранен'
                )
              )
            },
            () =>
              this.addFlashErrorMessage(
                this.translatePipe.transform(
                  'text.diplomProject.stageExists',
                  'Этап с такими данными уже существует'
                )
              )
          )
      }
    })
  }

  editStage(stage: Percentage) {
  const dialogRef = this.dialog.open(AddStageDialogComponent, {
    autoFocus: false,
    height: '100%',
    width: '600px',
    data: {
      id: stage.Id,
      title: this.translatePipe.transform(
        'text.diplomProject.editStage',
        'Редактирование этапа процентовки'
      ),
      name: stage.Name,
      percentage: stage.Percentage,
      date: stage.Date,
      selectedGroupsIds: stage.SelectedGroupsIds,
    },
  })

  dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe((result) => {
      this.dialogOpen = false
      this.pauseUntil = Date.now() + this.POLLING_INTERVAL
    if (result != null && result.name != null) {
      result.name = result.name.replace('\n', '')
      var checkTheme = this.percentages.find((i) => i.Name === result.name)
      const date = new Date(result.date)
      var stageDate = new Date(stage.Date)
      if (
        result.Id ||
        checkTheme == undefined ||
        stage.Percentage != result.percentage ||
        date.toISOString() != stageDate.toISOString()
      ) {
        date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
        this.percentagesService
          .editStage(
            Number(stage.Id),
            date.toISOString(),
            result.name,
            result.percentage,
            result.selectedGroupsIds,
          )
          .pipe(takeUntil(this.destroy$)).subscribe(() => {
            this.retrievePercentages()
            this.addFlashMessage(
              this.translatePipe.transform(
                'text.diplomProject.editStageAlert',
                'Этап успешно изменен'
              )
            )
          })
      } else {
        this.addFlashErrorMessage(
          this.translatePipe.transform(
            'text.diplomProject.stageExists',
            'Этап с такими данными уже существует'
          )
        )
      }
    }
  })
}

  deleteStage(id: string) {
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      autoFocus: false,
      width: '600px',
      data: {
        label: this.translatePipe.transform(
          'text.diplomProject.removeStage',
          'Удаление этапа процентовки'
        ),
        message: this.translatePipe.transform(
          'text.diplomProject.removeStageQuestion',
          'Вы действительно хотите удалить этап?'
        ),
        actionName: this.translatePipe.transform(
          'text.diplomProject.remove',
          'Удалить'
        ),
        color: 'primary',
      },
    })

    dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe((result) => {
      this.dialogOpen = false
      this.pauseUntil = Date.now() + this.POLLING_INTERVAL
      if (result != null && result) {
        this.percentagesService.deleteStage(Number(id)).pipe(takeUntil(this.destroy$)).subscribe(() => {
          this.retrievePercentages()
          this.addFlashMessage(
            this.translatePipe.transform(
              'text.diplomProject.removeAlert',
              'Этап успешно удален'
            )
          )
        })
      }
    })
  }

  addFlashMessage(msg: string) {
    this.toastr.success(msg)
  }

  addFlashErrorMessage(msg: string) {
    this.toastr.error(msg)
  }
}
