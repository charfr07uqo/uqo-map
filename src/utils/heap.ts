/** Tas binaire partagé par les calculs de plus court chemin. */

/** File de priorité minimale (tas binaire) pour l'algorithme de Dijkstra. */
export class MinHeap {
  private readonly items: [number, number][] = []

  get size(): number {
    return this.items.length
  }

  push(cost: number, node: number): void {
    const { items } = this
    items.push([cost, node])
    let i = items.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (items[parent][0] <= items[i][0]) break
      ;[items[parent], items[i]] = [items[i], items[parent]]
      i = parent
    }
  }

  pop(): [number, number] {
    const { items } = this
    const top = items[0]
    const last = items.pop()!
    if (items.length) {
      items[0] = last
      let i = 0
      for (;;) {
        const left = 2 * i + 1
        let small = i
        if (left < items.length && items[left][0] < items[small][0]) small = left
        if (left + 1 < items.length && items[left + 1][0] < items[small][0]) small = left + 1
        if (small === i) break
        ;[items[small], items[i]] = [items[i], items[small]]
        i = small
      }
    }
    return top
  }
}
