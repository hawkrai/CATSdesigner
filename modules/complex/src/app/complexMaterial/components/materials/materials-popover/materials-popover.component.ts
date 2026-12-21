import { Component, Inject, OnDestroy } from '@angular/core'
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog'
import { DialogData } from '../../../../models/DialogData'
import { AdaptivityService } from '../../../../service/adaptivity.service'
import { Adaptivity } from '../../../../models/Adaptivity'
import { ThemaStudyResult } from '../../../../models/ThemaStudyResult'
import { AdaptivityType } from '../../../../models/adaptivity-type.enum'
import { FileExtension } from '../../../../models/file/file-extension.enum'
import { LibreOfficeAvailabilityService } from '../../../../service/libre-office-availability.service'
import { ConvertedPdfService } from '../../../../service/converted-pdf.service'
import { StorageKeys } from '../../../../../../../../container/src/app/core/models/storage-keys.enum'
import { UserRole } from '../../../../../../../../container/src/app/core/models/user-role.enum'

@Component({
  selector: 'app-materials-popover',
  templateUrl: './materials-popover.component.html',
  styleUrls: ['./materials-popover.component.less'],
})
export class MaterialsPopoverComponent implements OnDestroy {
  public files = []
  page: number = 1
  path: string
  currentPathIndex: number
  materialPathes: string[]
  currentFilePath: string
  zoom: number = 1
  isDragging: boolean

  isLibreOfficeMode: boolean = false
  isGoogleDocsLoading: boolean = false

  themaId: string
  adaptivityType: number

  isAdaptive: boolean
  needToGetInitialTest: boolean
  shouldWaitPresettedTime: boolean
  showMaterial: boolean
  isEndLearning: boolean
  learnedThemas: ThemaStudyResult[] = []
  isPredTestNotLinked: boolean = false
  isAccessDenied: boolean = false
  canRestartLearning: boolean = false
  isThemaTestMissing: boolean = false
  isLector: boolean
  isTruncatedPdf: boolean = false
  complexName: string

  showTimer: boolean
  seconds: number
  studentSeconds: number = 0
  time: string
  private countDownTimerId: number
  private watchTimerId: number

  isTest: boolean
  testId: string
  testTitle: string
  isPredTest: boolean

  nextButtonVisible: boolean
  prevButtonVisible: boolean
  toTestButtonVisible: boolean
  toTestButtonEnabled: boolean
  zoomOutButtonVisible: boolean = true
  zoomInButtonVisible: boolean = true

  constructor(
    public dialogRef: MatDialogRef<MaterialsPopoverComponent>,
    private adaptivityService: AdaptivityService,
    @Inject(MAT_DIALOG_DATA) public data: DialogData,
    private libreOfficeAvailability: LibreOfficeAvailabilityService,
    private convertedPdfService: ConvertedPdfService
  ) {
    this.path = data.url
    this.isAdaptive = data.isAdaptive
    this.complexName = data.complexName
    this.materialPathes
    this.countWatchTime()

    const user = JSON.parse(localStorage.getItem(StorageKeys.CurrentUser))
    this.isLector = !!user && user.role === UserRole.Lector

    libreOfficeAvailability.getAvailability().subscribe(available => {
      this.isLibreOfficeMode = available
      if (this.materialPathes) {
        this.checkMaterialsContainerForButtonsVisibility()
      }
    })

    if (this.isAdaptive) {
      this.adaptivityType = data.adaptivityType
      this.initFieldsByAdaptivity(data.adaptivity)
    } else if (data.documents) {
      this.currentPathIndex = data.currentIndex !== undefined ? data.currentIndex : 0
      this.materialPathes = data.documents
      this.currentFilePath = this.materialPathes ? this.materialPathes[this.currentPathIndex] : ''
      this.showMaterial = true
      this.checkMaterialsContainerForButtonsVisibility()
    } else {
      this.showMaterial = true
      this.toTestButtonVisible = false
      this.prevButtonVisible = false
      this.nextButtonVisible = false
      if (data.url) {
        this.currentFilePath = data.url.replace('/api/Upload?fileName=', '')
      }
    }
  }

  initFieldsByAdaptivity(adaptivity: Adaptivity) {
    this.themaId = adaptivity.nextThemaId
    this.currentPathIndex = 0
    this.materialPathes = adaptivity.nextMaterialPaths
    this.currentFilePath = this.materialPathes && this.materialPathes.length ? this.materialPathes[0] : ''
    this.needToGetInitialTest = adaptivity.needToDoPredTest
    this.shouldWaitPresettedTime = adaptivity.shouldWaitPresettedTime
    this.isEndLearning = adaptivity.isLearningEnded
    this.learnedThemas = adaptivity.learnedThemas || []
    this.isAccessDenied = adaptivity.isAccessDenied
    this.canRestartLearning = adaptivity.canRestartLearning

    this.showMaterial = !(
      this.needToGetInitialTest ||
      this.isTest ||
      this.isEndLearning ||
      this.isAccessDenied
    )

    this.toTestButtonVisible = this.showMaterial
    this.zoomOutButtonVisible = true
    this.zoomInButtonVisible = true

    if (this.materialPathes) {
      this.checkMaterialsContainerForButtonsVisibility()
    }

    if (this.shouldWaitPresettedTime) {
      this.showTimer = true
      this.toTestButtonEnabled = false
      this.seconds = adaptivity.timeToWait
      this.countDown()
    } else {
      this.stopCountDown()
      this.showTimer = false
      this.toTestButtonEnabled = true
    }
  }

  onLearningFlowContinue(): void {
    this.processsTest()
  }

  processsTest() {
    if (this.isPredTest) {
      this.processAndSavePredTest()
    } else {
      this.processTestAndGetNext()
    }
  }

  processTestAndGetNext() {
    this.adaptivityService
      .getNextThemaRes(this.testId, this.themaId, this.adaptivityType)
      .subscribe((res) => {
        this.isTest = false
        this.studentSeconds = 0
        if (res.nextMaterialPaths && res.nextMaterialPaths.length) {
          this.path = '/api/Upload?fileName=' + res.nextMaterialPaths[0]
        }
        this.initFieldsByAdaptivity(res)
      })
  }

  processAndSavePredTest(): void {
    this.adaptivityService
      .processPredTtest(this.testId, this.adaptivityType)
      .subscribe((res) => {
        this.isTest = false
        this.studentSeconds = 0
        if (
          !res.isLearningEnded &&
          res.nextMaterialPaths &&
          res.nextMaterialPaths.length
        ) {
          this.path = '/api/Upload?fileName=' + res.nextMaterialPaths[0]
        }
        this.isPredTestNotLinked = res.needToDoPredTest
        this.initFieldsByAdaptivity(res)
        if (this.isPredTestNotLinked) {
          this.needToGetInitialTest = false
        }
      })
  }

  goToTests() {
    this.adaptivityService
      .getThemaTest(this.themaId, this.studentSeconds, this.adaptivityType)
      .subscribe((res) => {
        if (!res.testId || res.testId <= 0) {
          this.isThemaTestMissing = true
          return
        }
        this.isThemaTestMissing = false
        this.testId = `${res.testId}`
        this.testTitle = res.title
        this.isTest = true
        this.isPredTest = false

        this.showMaterial = false
        this.toTestButtonVisible = false
        this.prevButtonVisible = false
        this.nextButtonVisible = false
        this.needToGetInitialTest = false
        this.shouldWaitPresettedTime = false
      })
  }

  goToPredTest() {
    this.adaptivityService.getPredTestId().subscribe((res) => {
      sessionStorage.setItem(
        StorageKeys.AdaptiveLearningAlgorithm,
        String(this.adaptivityType)
      )
      this.testId = `${res}`
      this.testTitle = null
      this.isTest = true
      this.isPredTest = true
      this.isPredTestNotLinked = false

      this.showMaterial = false
      this.toTestButtonVisible = false
      this.prevButtonVisible = false
      this.nextButtonVisible = false
      this.needToGetInitialTest = false
      this.shouldWaitPresettedTime = false
    })
  }

  restartLearning(): void {
    this.adaptivityService.restartLearning().subscribe(() => {
      this.adaptivityService
        .getFirstThema(this.adaptivityType)
        .subscribe((res) => {
          this.isTest = false
          this.isPredTestNotLinked = false
          this.studentSeconds = 0
          this.initFieldsByAdaptivity(res)
        })
    })
  }

  goToPrevMaterial() {
    if (this.isLibreOfficeMode) {
      do {
        --this.currentPathIndex
        if (this.currentPathIndex < 0) {
          this.currentPathIndex = 0
          return
        }
      } while (this.materialPathes[this.currentPathIndex].toLowerCase().endsWith('.docx'))
    } else {
      --this.currentPathIndex
      if (this.currentPathIndex < 0) {
        this.currentPathIndex = 0
        return
      }
    }
    this.path = '/api/Upload?fileName=' + this.materialPathes[this.currentPathIndex]
    this.currentFilePath = this.materialPathes[this.currentPathIndex]
    this.isGoogleDocsLoading = true
    this.checkMaterialsContainerForButtonsVisibility()
  }

  goToNextMaterial() {
    if (this.isLibreOfficeMode) {
      do {
        ++this.currentPathIndex
        if (this.currentPathIndex >= this.materialPathes.length) {
          this.currentPathIndex = this.materialPathes.length - 1
          return
        }
      } while (this.materialPathes[this.currentPathIndex].toLowerCase().endsWith('.docx'))
    } else {
      ++this.currentPathIndex
      if (this.currentPathIndex >= this.materialPathes.length) {
        this.currentPathIndex = this.materialPathes.length - 1
        return
      }
    }
    this.path = '/api/Upload?fileName=' + this.materialPathes[this.currentPathIndex]
    this.currentFilePath = this.materialPathes[this.currentPathIndex]
    this.isGoogleDocsLoading = true
    this.checkMaterialsContainerForButtonsVisibility()
  }

  checkMaterialsContainerForButtonsVisibility() {
    this.prevButtonVisible = this.currentPathIndex != 0
    const nextIndex = this.currentPathIndex + 1
    const nextExists = nextIndex < this.materialPathes.length && !!this.materialPathes[nextIndex]
    const nextIsDocx = nextExists && this.materialPathes[nextIndex].toLowerCase().endsWith('.docx')
    this.nextButtonVisible = nextExists && (this.isLibreOfficeMode ? !nextIsDocx : true)
    this.toTestButtonVisible = this.isAdaptive && !this.nextButtonVisible
  }

  countDown() {
    this.stopCountDown()

    if (this.adaptivityType === AdaptivityType.Base || !(this.seconds > 0)) {
      this.seconds = 0
      this.toTestButtonEnabled = true
      this.showTimer = false
      return
    }

    this.time = this.getStrTime()
    this.countDownTimerId = window.setInterval(() => {
      this.seconds -= 1
      this.time = this.getStrTime()
      if (this.seconds <= 0) {
        this.toTestButtonEnabled = true
        this.showTimer = false
        this.stopCountDown()
      }
    }, 1000)
  }

  countWatchTime() {
    this.watchTimerId = window.setInterval(() => {
      this.studentSeconds += 1
    }, 1000)
  }

  getStrTime(): string {
    const seconds = Math.max(this.seconds, 0)
    const min = Math.floor(seconds / 60)
    const sec = seconds % 60
    const minStr = min < 10 ? '0' + min : `${min}`
    const secStr = sec < 10 ? '0' + sec : `${sec}`
    return `${minStr}:${secStr}`
  }

  ngOnDestroy(): void {
    this.stopCountDown()
    window.clearInterval(this.watchTimerId)
  }

  private stopCountDown(): void {
    if (this.countDownTimerId) {
      window.clearInterval(this.countDownTimerId)
      this.countDownTimerId = undefined
    }
  }

  onNoClick(): void {
    this.dialogRef.close(this.studentSeconds)
  }

  get isToolbarVisible(): boolean {
    return (
      !this.needToGetInitialTest &&
      !this.isTest &&
      !this.isEndLearning &&
      !this.isPredTestNotLinked &&
      !this.isAccessDenied
    )
  }

  get hasCurrentMaterial(): boolean {
    return !!this.currentViewerFilePath
  }

  get isBuiltInViewerMode(): boolean {
    return this.isLibreOfficeMode || this.isPdfFile(this.currentViewerFilePath)
  }

  get googleDocsUrl(): string {
    const publicFileUrl = `${window.location.origin}/api/Upload?fileName=${this.currentViewerFilePath}`
    return `https://docs.google.com/gview?url=${encodeURIComponent(publicFileUrl)}&embedded=true`
  }

  private get currentViewerFilePath(): string {
    return this.currentFilePath || (this.path ? this.path.replace('/api/Upload?fileName=', '') : '')
  }

  private isPdfFile(filePath: string): boolean {
    return !!filePath && filePath.toLowerCase().endsWith(`.${FileExtension.Pdf}`)
  }

  onPdfLoaded(): void {
    if (!this.isLector) {
      return
    }

    const filePath = this.currentViewerFilePath
    this.convertedPdfService.isTruncated(filePath).subscribe((isTruncated) => {
      if (filePath === this.currentViewerFilePath) {
        this.isTruncatedPdf = isTruncated
      }
    })
  }

  zoomIn() {
    this.zoom = this.zoom + 0.25
  }

  zoomOut() {
    if (this.zoom > 1) {
      this.zoom = this.zoom - 0.25
    }
  }

  onDrag(event: MouseEvent, pdfViewer: any) {
    if (this.isDragging && !this.isTextSelected()) {
      const x =
        pdfViewer.element.nativeElement.children[0].scrollLeft - event.movementX
      const y =
        pdfViewer.element.nativeElement.children[0].scrollTop - event.movementY
      pdfViewer.element.nativeElement.children[0].scrollTo(x, y)
    }
  }
  onDragStarted(event: MouseEvent) {
    this.isDragging = true
  }
  onDragEnded(event: MouseEvent, note: 'up' | 'leave') {
    this.isDragging = false
  }

  isTextSelected() {
    return window.getSelection().toString().length > 0
  }
}
