package com.securex.app.ui

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.RecyclerView
import com.securex.app.R
import com.securex.app.databinding.ItemScanResultBinding
import com.securex.app.network.AnalysisResult

class HistoryAdapter(
    private var items: List<AnalysisResult>,
    private val onItemClick: (AnalysisResult) -> Unit
) : RecyclerView.Adapter<HistoryAdapter.ViewHolder>() {

    inner class ViewHolder(val binding: ItemScanResultBinding) :
        RecyclerView.ViewHolder(binding.root)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val binding = ItemScanResultBinding.inflate(
            LayoutInflater.from(parent.context), parent, false
        )
        return ViewHolder(binding)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        val item = items[position]
        val context = holder.itemView.context
        with(holder.binding) {
            textApp.text = item.analyzedApp
            textThreatType.text = item.threatType
            textReason.text = item.reason
            textRiskScore.text = "${item.riskScore}"
            textSeverity.text = item.severity
            textSourceText.text = item.sourceText

            // Colors now come from colors.xml (single source of truth) instead
            // of being duplicated as hardcoded hex strings here - keeps this
            // in sync automatically if the palette is ever updated in one place.
            val colorRes = when (item.severity) {
                "Critical" -> R.color.risk_critical
                "High" -> R.color.risk_high
                "Medium" -> R.color.risk_medium
                else -> R.color.risk_low
            }
            val color = ContextCompat.getColor(context, colorRes)
            severityIndicator.setBackgroundColor(color)
            textRiskScore.setTextColor(color)

            root.setOnClickListener { onItemClick(item) }
        }
    }

    override fun getItemCount(): Int = items.size

    fun updateItems(newItems: List<AnalysisResult>) {
        items = newItems
        notifyDataSetChanged()
    }
}
