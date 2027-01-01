import SwiftUI

enum SetInput {
  #if DEBUG
    static func checks() -> Bool {
      var entry = Record(title: "Goblet squat", amount: 8, unit: "reps", source: "Manual")
      let encoder = JSONEncoder()
      let decoder = JSONDecoder()
      do {
        let old = try decoder.decode(Record.self, from: encoder.encode(entry))
        entry.weightKg = number("12,5", whole: false)
        let new = try decoder.decode(Record.self, from: encoder.encode(entry))
        return old.weightKg == nil && new.weightKg == 12.5 && old.id == new.id
          && number(" 5 ", whole: true) == 5
          && ["", "0", "-1", "3.5", "NaN", "1e5", "100000"].allSatisfy {
            number($0, whole: true) == nil
          }
      } catch { return false }
    }
  #endif
  static func number(_ text: String, whole: Bool) -> Double? {
    let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
      .replacingOccurrences(of: ",", with: ".")
    guard clean.allSatisfy({ $0.isNumber || $0 == "." }),
      let value = Double(clean), value.isFinite, value > 0, value <= 99999,
      !whole || value.rounded() == value
    else { return nil }
    return value
  }
}

struct ManualSet: View {
  @EnvironmentObject var data: Journal
  @Environment(\.dismiss) private var dismiss
  private enum Field { case reps, weight }
  @FocusState private var field: Field?
  @State private var quantity = ""
  @State private var weight = ""
  @State private var saving = false
  @State private var failed = false
  let move: Movement

  private var amount: Double? { SetInput.number(quantity, whole: move.unit != "sec") }
  private var load: Double? { SetInput.number(weight, whole: false) }
  private var valid: Bool { amount != nil && (weight.isEmpty || load != nil) }
  private var label: String {
    move.unit == "sec" ? "Seconds" : move.unit == "attempts" ? "Attempts" : "Reps"
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      Text("Log a set").font(.title2.bold())
      if let previous = data.records.first(where: {
        $0.title == move.name && $0.unit == move.unit && $0.source == "Manual"
      }) {
        Button {
          quantity = previous.amount.formatted(.number.grouping(.never))
          weight = previous.weightKg?.formatted(.number.grouping(.never)) ?? ""
        } label: {
          Label(
            "Repeat " + previous.reading
              + (previous.weightKg.map { " · " + $0.formatted() + " kg" } ?? ""),
            systemImage: "arrow.counterclockwise")
        }.buttonStyle(FitButton())
      }
      HStack {
        TextField(label, text: $quantity)
          .keyboardType(move.unit == "sec" ? .decimalPad : .numberPad)
          .focused($field, equals: .reps).accessibilityIdentifier("setQuantity")
        if field == .reps {
          Button {
            field = .weight
          } label: {
            Image(systemName: "arrow.down").frame(width: 44, height: 44)
              .lens(22, interactive: true)
          }.accessibilityLabel("Add weight")
        }
      }
      HStack {
        TextField("Weight in kg (optional)", text: $weight)
          .keyboardType(.decimalPad).focused($field, equals: .weight).accessibilityIdentifier(
            "setWeight")
        if field != nil {
          Button {
            field = nil
          } label: {
            Image(systemName: "keyboard.chevron.compact.down").frame(width: 44, height: 44)
              .lens(22, interactive: true)
          }.accessibilityLabel("Finish entering set")
        }
      }
      if !quantity.isEmpty && amount == nil {
        Text(move.unit == "sec" ? "Enter a positive duration." : "Enter a positive whole number.")
          .font(.caption).foregroundStyle(.red)
      } else if !weight.isEmpty && load == nil {
        Text("Enter a positive weight or leave it blank for bodyweight.")
          .font(.caption).foregroundStyle(.red)
      } else if let amount, let load, move.unit == "reps" {
        Text("Total load · " + (amount * load).formatted() + " kg").font(.headline)
          .contentTransition(.numericText())
      }
      Button("Save set") {
        guard valid, let amount, !saving else { return }
        saving = true
        let entry = Record(
          title: move.name, amount: amount, unit: move.unit, source: "Manual", weightKg: load)
        if data.save(entry) {
          dismiss()
        } else {
          saving = false
          failed = true
        }
      }.buttonStyle(FitPrimary()).disabled(!valid || saving)
        .alert("Unable to save this set", isPresented: $failed) {
          Button("OK", role: .cancel) { data.error = nil }
        } message: {
          Text(data.error ?? "Try again.")
        }
    }.textFieldStyle(FitField()).panel()
  }
}
