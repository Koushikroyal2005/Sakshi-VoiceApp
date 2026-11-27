/** A disposed scope can never own another completion, including Strict Mode replay. */
export class OperationScope {
  private owner: object | null = null
  private revision = 0
  activate() {
    return (this.owner = {})
  }
  dispose(owner: object) {
    if (this.owner === owner) this.owner = null
  }
  capture() {
    return this.owner
  }
  owns(owner: object | null) {
    return owner !== null && this.owner === owner
  }
  invalidateReads() {
    this.revision++
  }
  readTicket() {
    return ++this.revision
  }
  accepts(owner: object | null, ticket: number) {
    return this.owns(owner) && this.revision === ticket
  }
}
