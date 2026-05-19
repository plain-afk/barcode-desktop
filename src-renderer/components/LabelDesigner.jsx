import React, { useState, useRef, useEffect } from 'react'
import bwipjs from 'bwip-js'
import { labelTemplates, paperSizes, industryBarcodes, printerConfigs, paperTypes, exportFormats } from './LabelTemplates'
import { api } from '../api'

const LabelDesigner = () => {
  const canvasRef = useRef(null)
  const [labelConfig, setLabelConfig] = useState({
    width: 639,  
    height: 639,
    companyName: 'Barcode Manager',
    title: 'Sample Product',
    subtitle: '',
    barcode: 'L-WBSCASE',
    barcodeType: 'code128',
    logo: null,
    qrCode: '',
    qrCodeEnabled: false,
    productPhoto: null,
    photoEnabled: false,
    customFields: [
      { label: 'Item Details:', value: '' },
      { label: 'Qty Per Case:', value: '15' },
      { label: 'Qty Per Pallet:', value: 'N/A' }
    ],
    fontSettings: {
      companyFont: { family: 'Arial', size: 36, weight: 'bold', color: '#000000' }, // Mula 18 ginawang 36
      titleFont: { family: 'Arial', size: 48, weight: 'bold', color: '#000000' },   // Mula 20 ginawang 48
      subtitleFont: { family: 'Arial', size: 28, weight: 'normal', color: '#000000' }, // Mula 14 ginawang 28
      fieldFont: { family: 'Arial', size: 24, weight: 'normal', color: '#000000' },    // Mula 12 ginawang 24
      barcodeTextFont: { family: 'Arial', size: 24, weight: 'bold', color: '#000000' }, // Mula 14 ginawang 24
      sequenceFont: { family: 'Arial', size: 20, weight: 'bold', color: '#000000' },
    },
    styleSettings: {
      backgroundColor: '#FFFFFF',
      borderColor: '#000000',
      borderWidth: 2, // Pwede mo rin itong gawing 0 kung ayaw mo ng box line sa paligid
      borderStyle: 'solid',
      padding: 0, // 👈 MULA 20, GAWIN MONG 0 PARA WALA AGAD MARGIN
      textAlign: 'left',
      lineSpacing: 45,
    },
    barcodeSettings: {
      width: 200,
      height: 50,
      showText: true,
      x: 0, // X offset from center
      y: 0  // Y offset from auto-calculated position
    },
    qrCodeSettings: {
      width: 100,
      height: 100,
      position: 'right',
      x: 0, // X offset from calculated position
      y: 0  // Y offset from calculated position
    },
    photoSettings: {
      width: 80,
      height: 80,
      position: 'left'
    },
    isSequenceEnabled: false,
    sequenceCurrent: 1,
    sequenceTotal: 10,
    sequencePrefix: 'Box ',
    sequenceX: 0, // Idagdag ito para sa Left/Right
    sequenceY: 0,  // Idagdag ito para sa Up/Down
    lockedElements: {
      company: false,
      title: false,
      subtitle: false,
      customFields: false,
      barcode: false,
      qrcode: false,
      sequence: false
    },
    companyOffset: { x: 0, y: 0 },
    titleOffset: { x: 0, y: 0 },
    subtitleOffset: { x: 0, y: 0 },
    customFieldsOffset: { x: 0, y: 0 }
  })

  const [selectedTemplate, setSelectedTemplate] = useState('standard')
  const [selectedPaperSize, setSelectedPaperSize] = useState('4x3')
  const [selectedPrinter, setSelectedPrinter] = useState('BLP-410')
  const [selectedPaperType, setSelectedPaperType] = useState('gap')
  const [selectedExportFormat, setSelectedExportFormat] = useState('BMP')
  const [labelRotation, setLabelRotation] = useState(0)
  const [exportDPI, setExportDPI] = useState(203)
  const [products, setProducts] = useState([])
  const [selectedProduct, setSelectedProduct] = useState('')
  const [templates, setTemplates] = useState([])
  const [showTemplateSave, setShowTemplateSave] = useState(false)
  const [templateName, setTemplateName] = useState('')
  const [templateDescription, setTemplateDescription] = useState('')
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false)
  const [isPrinting, setIsPrinting] = useState(false)
  const [auditLogs, setAuditLogs] = useState([])
  const [showPrintModal, setShowPrintModal] = useState(false)
  const [previewImages, setPreviewImages] = useState([]) // Ginawa nating Array
  const [isPreparingPreview, setIsPreparingPreview] = useState(false) // Bagong loading state
  const hitBoxes = useRef({}) // Dito natin isesave ang x, y, width, at height ng bawat element
  const [dragState, setDragState] = useState({
    isDragging: false,
    target: null, // Pwedeng 'barcode', 'qrcode', o 'sequence'
    startX: 0,
    startY: 0
  })

  const [dimensionUnit, setDimensionUnit] = useState('mm'); // Options: 'mm', 'cm', 'in', 'px'

  // Helper function: Convert Pixel to Selected Unit
  const convertPxToUnit = (px) => {
    if (dimensionUnit === 'px') return px;
    if (dimensionUnit === 'in') return (px / exportDPI).toFixed(2);
    if (dimensionUnit === 'cm') return ((px / exportDPI) * 2.54).toFixed(2);
    return ((px / exportDPI) * 25.4).toFixed(1); // default is mm
  };

  // Helper function: Convert Selected Unit back to Pixel for Canvas
  const convertUnitToPx = (value) => {
    const num = parseFloat(value) || 0;
    if (dimensionUnit === 'px') return Math.round(num);
    if (dimensionUnit === 'in') return Math.round(num * exportDPI);
    if (dimensionUnit === 'cm') return Math.round((num / 2.54) * exportDPI);
    return Math.round((num / 25.4) * exportDPI); // default is mm
  };

  // Auto-Scale Logic para sumabay ang content sa paglaki/pagliit ng papel
  const autoScaleConfig = (prevConfig, newWidth, newHeight) => {
    // Kumuha ng multiplier ratio
    let scale = 1;
    if (newWidth !== prevConfig.width) {
      scale = newWidth / prevConfig.width;
    } else if (newHeight !== prevConfig.height) {
      scale = newHeight / prevConfig.height;
    }

    if (scale === 1) return { ...prevConfig, width: newWidth, height: newHeight }; // Walang nagbago

    // Helper functions para sa computation
    const safeScale = (val) => Math.max(1, Math.round(val * scale)); // Bawal mag 0
    const roundScale = (val) => Math.round(val * scale); // Pwede mag 0 (para sa padding at positions)

    return {
      ...prevConfig,
      width: newWidth,
      height: newHeight,
      fontSettings: {
        ...prevConfig.fontSettings,
        companyFont: { ...prevConfig.fontSettings.companyFont, size: safeScale(prevConfig.fontSettings.companyFont.size) },
        titleFont: { ...prevConfig.fontSettings.titleFont, size: safeScale(prevConfig.fontSettings.titleFont.size) },
        subtitleFont: { ...prevConfig.fontSettings.subtitleFont, size: safeScale(prevConfig.fontSettings.subtitleFont.size) },
        fieldFont: { ...prevConfig.fontSettings.fieldFont, size: safeScale(prevConfig.fontSettings.fieldFont.size) },
        barcodeTextFont: { ...prevConfig.fontSettings.barcodeTextFont, size: safeScale(prevConfig.fontSettings.barcodeTextFont?.size || 14) },
        sequenceFont: { ...prevConfig.fontSettings.sequenceFont, size: safeScale(prevConfig.fontSettings.sequenceFont?.size || 20) }
      },
      styleSettings: {
        ...prevConfig.styleSettings,
        padding: roundScale(prevConfig.styleSettings.padding),
        lineSpacing: safeScale(prevConfig.styleSettings.lineSpacing),
        borderWidth: roundScale(prevConfig.styleSettings.borderWidth)
      },
      barcodeSettings: {
        ...prevConfig.barcodeSettings,
        width: safeScale(prevConfig.barcodeSettings.width),
        height: safeScale(prevConfig.barcodeSettings.height),
        x: roundScale(prevConfig.barcodeSettings.x || 0),
        y: roundScale(prevConfig.barcodeSettings.y || 0)
      },
      qrCodeSettings: {
        ...prevConfig.qrCodeSettings,
        width: safeScale(prevConfig.qrCodeSettings.width),
        height: safeScale(prevConfig.qrCodeSettings.height),
        x: roundScale(prevConfig.qrCodeSettings.x || 0),
        y: roundScale(prevConfig.qrCodeSettings.y || 0)
      },
      photoSettings: {
        ...prevConfig.photoSettings,
        width: safeScale(prevConfig.photoSettings.width),
        height: safeScale(prevConfig.photoSettings.height)
      },
      companyOffset: { x: roundScale(prevConfig.companyOffset?.x || 0), y: roundScale(prevConfig.companyOffset?.y || 0) },
      titleOffset: { x: roundScale(prevConfig.titleOffset?.x || 0), y: roundScale(prevConfig.titleOffset?.y || 0) },
      subtitleOffset: { x: roundScale(prevConfig.subtitleOffset?.x || 0), y: roundScale(prevConfig.subtitleOffset?.y || 0) },
      customFieldsOffset: { x: roundScale(prevConfig.customFieldsOffset?.x || 0), y: roundScale(prevConfig.customFieldsOffset?.y || 0) },
      sequenceX: roundScale(prevConfig.sequenceX || 0),
      sequenceY: roundScale(prevConfig.sequenceY || 0)
    };
  };

  // Helper functions
  const updateFontSetting = (fontType, property, value) => {
    setLabelConfig(prev => ({
      ...prev,
      fontSettings: {
        ...prev.fontSettings,
        [fontType]: {
          ...prev.fontSettings[fontType],
          [property]: value
        }
      }
    }))
  }

  const updateStyleSetting = (property, value) => {
    setLabelConfig(prev => ({
      ...prev,
      styleSettings: {
        ...prev.styleSettings,
        [property]: value
      }
    }))
  }

  const updateBarcodeSettings = (property, value) => {
    setLabelConfig(prev => ({
      ...prev,
      barcodeSettings: {
        ...prev.barcodeSettings,
        [property]: value
      }
    }))
  }

  const updateQrCodeSettings = (property, value) => {
    setLabelConfig(prev => ({
      ...prev,
      qrCodeSettings: {
        ...prev.qrCodeSettings,
        [property]: value
      }
    }))
  }

  const updatePhotoSettings = (property, value) => {
    setLabelConfig(prev => ({
      ...prev,
      photoSettings: {
        ...prev.photoSettings,
        [property]: value
      }
    }))
  }

  const addCustomField = () => {
    setLabelConfig(prev => ({
      ...prev,
      customFields: [...prev.customFields, { label: '', value: '' }]
    }))
  }

  const updateCustomField = (index, field, value) => {
    setLabelConfig(prev => ({
      ...prev,
      customFields: prev.customFields.map((item, i) => 
        i === index ? { ...item, [field]: value } : item
      )
    }))
  }

  const removeCustomField = (index) => {
    setLabelConfig(prev => ({
      ...prev,
      customFields: prev.customFields.filter((_, i) => i !== index)
    }))
  }

  // Generate barcode
  const generateBarcode = async (text, type, settings = {}) => {
    try {
      const canvas = document.createElement('canvas')
      const barcodeWidth = settings.width || 200
      const barcodeHeight = settings.height || 50
      
      bwipjs.toCanvas(canvas, {
        bcid: type,
        text: text,
        width: Math.round(barcodeWidth / 10),
        height: Math.round(barcodeHeight / 2),
        includetext: false,
        textxalign: 'center',
        backgroundcolor: 'FFFFFF',
        color: '000000'
      })
      return canvas
    } catch (error) {
      console.error('Barcode generation error:', error)
      return null
    }
  }

  const resetLayout = () => {
    setLabelConfig(prev => ({
      ...prev,
      companyOffset: { x: 0, y: 0 },
      titleOffset: { x: 0, y: 0 },
      subtitleOffset: { x: 0, y: 0 },
      customFieldsOffset: { x: 0, y: 0 },
      sequenceX: 0,
      sequenceY: 0,
      barcodeSettings: { ...prev.barcodeSettings, x: 0, y: 0 },
      qrCodeSettings: { ...prev.qrCodeSettings, x: 0, y: 0 }
    }))
  }

  // Render label
  const renderLabel = async () => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    const { width, height, fontSettings, styleSettings } = labelConfig
    
    canvas.width = width
    canvas.height = height

    // Clear canvas with background
    ctx.fillStyle = styleSettings.backgroundColor
    ctx.fillRect(0, 0, width, height)

    // Apply border
    if (styleSettings.borderColor !== '#ffffff' && styleSettings.borderWidth > 0) {
      ctx.strokeStyle = styleSettings.borderColor
      ctx.lineWidth = styleSettings.borderWidth
      if (styleSettings.borderStyle === 'dashed') ctx.setLineDash([5, 5])
      ctx.strokeRect(0, 0, width, height)
      ctx.setLineDash([])
    }

    // 🔥 FIX: Gawing 'top' ang baseline para WALANG patagong ghost margin!
    ctx.textBaseline = 'top'

    // 1. BATCH / SEQUENCE NUMBER
    if (labelConfig.isSequenceEnabled) {
      const seqFont = fontSettings.sequenceFont || { family: 'Arial', size: 20, weight: 'bold', color: '#000000' }
      const seqText = `${labelConfig.sequencePrefix || ''}${labelConfig.sequenceCurrent || 1}/${labelConfig.sequenceTotal || 10}`
      ctx.fillStyle = seqFont.color
      ctx.font = `${seqFont.weight} ${seqFont.size}px ${seqFont.family}`
      ctx.textAlign = 'right'
      
      const seqX = (width - styleSettings.padding) + (labelConfig.sequenceX || 0)
      const seqY = styleSettings.padding + (labelConfig.sequenceY || 0)
      
      ctx.fillText(seqText, seqX, seqY)

      const textWidth = ctx.measureText(seqText).width;
      hitBoxes.current.sequence = { x: seqX - textWidth, y: seqY, w: textWidth, h: seqFont.size + 4 };
    }

    // 🔥 FIX: Magsisimula tayo eksakto kung ano ang padding. Pag 0 ang padding, 0 px talaga sa taas!
    let currentY = styleSettings.padding

    // 2. COMPANY NAME
    if (labelConfig.companyName) {
      const companyFont = fontSettings.companyFont
      ctx.fillStyle = companyFont.color
      ctx.font = `${companyFont.weight} ${companyFont.size}px ${companyFont.family}`
      ctx.textAlign = 'left'
      
      const cx = styleSettings.padding + (labelConfig.companyOffset?.x || 0)
      const cy = currentY + (labelConfig.companyOffset?.y || 0)
      ctx.fillText(labelConfig.companyName, cx, cy)
      
      hitBoxes.current.company = { x: cx, y: cy, w: ctx.measureText(labelConfig.companyName).width, h: companyFont.size + 4 }
      currentY += companyFont.size + (styleSettings.lineSpacing * 0.5)
    }

    // 3. PRODUCT TITLE
    if (labelConfig.title) {
      const titleFont = fontSettings.titleFont
      ctx.fillStyle = titleFont.color
      ctx.font = `${titleFont.weight} ${titleFont.size}px ${titleFont.family}`
      ctx.textAlign = styleSettings.textAlign
      
      const baseTitleX = styleSettings.textAlign === 'center' ? width / 2 : styleSettings.padding
      const tx = baseTitleX + (labelConfig.titleOffset?.x || 0)
      const ty = currentY + (labelConfig.titleOffset?.y || 0)
      ctx.fillText(labelConfig.title, tx, ty)
      
      const titleWidth = ctx.measureText(labelConfig.title).width
      hitBoxes.current.title = { x: styleSettings.textAlign === 'center' ? tx - (titleWidth / 2) : tx, y: ty, w: titleWidth, h: titleFont.size + 4 }
      currentY += titleFont.size + (styleSettings.lineSpacing * 0.5)
    }

    // 4. SUBTITLE
    if (labelConfig.subtitle) {
      const subtitleFont = fontSettings.subtitleFont
      ctx.fillStyle = subtitleFont.color
      ctx.font = `${subtitleFont.weight} ${subtitleFont.size}px ${subtitleFont.family}`
      
      const baseSubX = styleSettings.textAlign === 'center' ? width / 2 : styleSettings.padding
      const sx = baseSubX + (labelConfig.subtitleOffset?.x || 0)
      const sy = currentY + (labelConfig.subtitleOffset?.y || 0)
      ctx.fillText(labelConfig.subtitle, sx, sy)
      
      const subWidth = ctx.measureText(labelConfig.subtitle).width
      hitBoxes.current.subtitle = { x: styleSettings.textAlign === 'center' ? sx - (subWidth / 2) : sx, y: sy, w: subWidth, h: subtitleFont.size + 4 }
      currentY += subtitleFont.size + (styleSettings.lineSpacing * 0.5)
    }

    // 5. CUSTOM FIELDS
    const fieldFont = fontSettings.fieldFont
    ctx.fillStyle = fieldFont.color
    ctx.font = `${fieldFont.weight} ${fieldFont.size}px ${fieldFont.family}`
    ctx.textAlign = 'left'
    
    let cfStartY = currentY
    let maxCfWidth = 0
    let cfCount = 0

    labelConfig.customFields.forEach(field => {
      if (field.label && field.value) {
        const fx = styleSettings.padding + (labelConfig.customFieldsOffset?.x || 0)
        const fy = currentY + (labelConfig.customFieldsOffset?.y || 0)
        
        ctx.fillText(field.label, fx, fy)
        
        const labelWidth = ctx.measureText(field.label).width
        const valueX = fx + labelWidth + (fieldFont.size * 0.8) // Proportional spacing
        
        ctx.fillText(field.value, valueX, fy)
        
        const totalWidth = labelWidth + (fieldFont.size * 0.8) + ctx.measureText(field.value).width
        if (totalWidth > maxCfWidth) maxCfWidth = totalWidth
        
        currentY += styleSettings.lineSpacing
        cfCount++
      }
    })

    if (cfCount > 0) {
      hitBoxes.current.customFields = { x: styleSettings.padding + (labelConfig.customFieldsOffset?.x || 0), y: cfStartY + (labelConfig.customFieldsOffset?.y || 0), w: maxCfWidth, h: (cfCount * styleSettings.lineSpacing) }
    }

    if (cfCount > 0) currentY += (styleSettings.lineSpacing * 0.5)

    // 6. PHOTO
    if (labelConfig.photoEnabled && labelConfig.productPhoto) {
      try {
        const img = new Image()
        img.onload = () => {
          const photoSettings = labelConfig.photoSettings
          let photoX = styleSettings.padding
          if (photoSettings.position === 'right') photoX = width - photoSettings.width - styleSettings.padding
          else if (photoSettings.position === 'center') photoX = (width - photoSettings.width) / 2
          ctx.drawImage(img, photoX, currentY, photoSettings.width, photoSettings.height)
        }
        img.src = labelConfig.productPhoto
        currentY += labelConfig.photoSettings.height + 15
      } catch (error) { console.error(error) }
    }

    // 7. QR CODE
    if (labelConfig.qrCodeEnabled && labelConfig.qrCode) {
      try {
        const qrCanvas = await generateBarcode(labelConfig.qrCode, 'qrcode', labelConfig.qrCodeSettings)
        if (qrCanvas) {
          const qrSettings = labelConfig.qrCodeSettings
          let baseQrX = styleSettings.padding
          if (qrSettings.position === 'right') baseQrX = width - qrSettings.width - styleSettings.padding
          else if (qrSettings.position === 'center') baseQrX = (width - qrSettings.width) / 2
          
          const qrX = baseQrX + (qrSettings.x || 0)
          const qrY = currentY + (qrSettings.y || 0)
          
          ctx.drawImage(qrCanvas, qrX, qrY, qrSettings.width, qrSettings.height)
          hitBoxes.current.qrcode = { x: qrX, y: qrY, w: qrSettings.width, h: qrSettings.height };
        }
      } catch (error) { console.error(error) }
    }

    // 8. BARCODE
    if (labelConfig.barcode) {
      const barcodeCanvas = await generateBarcode(labelConfig.barcode, labelConfig.barcodeType, labelConfig.barcodeSettings)
      if (barcodeCanvas) {
        const targetWidth = labelConfig.barcodeSettings.width
        const targetHeight = labelConfig.barcodeSettings.height
        
        const baseBarcodeX = (width - targetWidth) / 2
        const barcodeX = baseBarcodeX + (labelConfig.barcodeSettings.x || 0)

        // 🔥 FIX: I-ANCHOR SA ILALIM (BOTTOM EDGE) 🔥
        const barcodeFont = fontSettings.barcodeTextFont || { family: 'Arial', size: 14, weight: 'bold', color: '#000000' }
        const textAllowance = labelConfig.barcodeSettings.showText ? barcodeFont.size + 15 : 0
        
        // Kukunin ang height ng papel, ibabawas ang padding, height ng barcode, at allowance ng text
        const baseBarcodeY = height - targetHeight - textAllowance - styleSettings.padding
        const barcodeY = baseBarcodeY + (labelConfig.barcodeSettings.y || 0)
        
        ctx.drawImage(barcodeCanvas, barcodeX, barcodeY, targetWidth, targetHeight)
        
        if (labelConfig.barcodeSettings.showText) {
          ctx.fillStyle = barcodeFont.color
          ctx.font = `${barcodeFont.weight} ${barcodeFont.size}px ${barcodeFont.family}`
          ctx.textAlign = 'center'
          
          const textX = barcodeX + (targetWidth / 2)
          // Ipoposisyon ang text saktong nasa ilalim ng barcode, bago mag-padding
          const textY = barcodeY + targetHeight + (barcodeFont.size * 0.8) 
          ctx.fillText(labelConfig.barcode, textX, textY)
        }

        hitBoxes.current.barcode = { 
          x: barcodeX, 
          y: barcodeY, 
          w: targetWidth, 
          h: targetHeight + textAllowance 
        };
      }
    }
  }


  // Load functions
  const loadProducts = async () => {
    try {
      const data = await api.getAllProducts()
      setProducts(data)
    } catch (error) {
      console.error('Error loading products:', error)
    }
  }

  const loadTemplates = async () => {
    try {
      const data = await api.getAllTemplates()
      setTemplates(data)
    } catch (error) {
      console.error('Error loading templates:', error)
    }
  }

  const exportLabel = async () => {
    const canvas = canvasRef.current
    if (!canvas) return

    try {
      // Create export canvas with proper DPI scaling
      const exportCanvas = document.createElement('canvas')
      const exportCtx = exportCanvas.getContext('2d')
      
      // Calculate export dimensions based on selected DPI
      const scaleFactor = exportDPI / 96 // Assuming 96 DPI as base
      const exportWidth = Math.round(labelConfig.width * scaleFactor)
      const exportHeight = Math.round(labelConfig.height * scaleFactor)
      
      exportCanvas.width = exportWidth
      exportCanvas.height = exportHeight
      
      // Scale the context to maintain quality
      exportCtx.scale(scaleFactor, scaleFactor)
      
      // Apply rotation if specified
      if (labelRotation !== 0) {
        const centerX = labelConfig.width / 2
        const centerY = labelConfig.height / 2
        exportCtx.translate(centerX, centerY)
        exportCtx.rotate((labelRotation * Math.PI) / 180)
        exportCtx.translate(-centerX, -centerY)
      }
      
      // Draw the original canvas content
      exportCtx.drawImage(canvas, 0, 0)
      
      // Get the export format details
      const format = exportFormats[selectedExportFormat]
      const mimeType = format?.mimeType || 'image/png'
      const extension = format?.extension || 'png'
      
      // Generate filename with proper naming
      const timestamp = new Date().toISOString().slice(0, 19).replace(/[:.]/g, '-')
      const fileName = `${labelConfig.title || 'label'}_${labelConfig.barcode || 'custom'}_${exportDPI}dpi_${timestamp}.${extension}`
      
      // Convert to blob with appropriate format
      exportCanvas.toBlob(async (blob) => {
        if (!blob) {
          alert('Error creating export blob')
          return
        }

        const base64 = await new Promise(resolve => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result)
          reader.readAsDataURL(blob)
        })
        
        try {
          // Create download link
          const link = document.createElement('a')
          link.download = fileName
          link.href = base64
          document.body.appendChild(link)
          link.click()
          document.body.removeChild(link)
          
          // Show success message with export details
          const exportDetails = `
Format: ${format?.name || selectedExportFormat}
Resolution: ${exportDPI} DPI
Dimensions: ${Math.round((exportWidth / exportDPI) * 25.4)}×${Math.round((exportHeight / exportDPI) * 25.4)}mm
Rotation: ${labelRotation}°
File: ${fileName}`
          
          alert(`Label exported successfully!\n${exportDetails}`)
        } catch (error) {
          console.error('Export error:', error)
          alert('Error downloading exported label')
        }
      }, mimeType, format?.thermalOptimized ? 1.0 : 0.9) // Full quality for thermal formats
      
    } catch (error) {
      console.error('Export error:', error)
      alert('Error creating export: ' + error.message)
    }
  }

  // Product functions
  const loadProductData = async (productId) => {
    if (!productId) {
      setSelectedProduct('')
      return
    }
    
    try {
      const product = products.find(p => p.id === parseInt(productId))
      if (product) {
        setLabelConfig(prev => ({
          ...prev,
          title: product.name,
          subtitle: `SKU: ${product.sku}`,
          barcode: product.barcode || product.sku,
          barcodeType: product.barcode_type || 'code128',
          productPhoto: product.photo_path || product.image_path || null,
          photoEnabled: !!(product.photo_path || product.image_path),
          qrCode: product.sku, // Use SKU for QR code by default
          customFields: [
            { label: 'Product:', value: product.name },
            { label: 'SKU:', value: product.sku },
            { label: 'Category:', value: product.category || '' },
            { label: 'Price:', value: product.price ? `$${product.price.toFixed(2)}` : '' },
            { label: 'Weight:', value: product.weight || '' },
            { label: 'Manufacturer:', value: product.manufacturer || '' }
          ].filter(field => field.value)
        }))
        setSelectedProduct(productId)
      }
    } catch (error) {
      console.error('Error loading product:', error)
    }
  }

  // Template functions
  const loadTemplate = (templateKey) => {
    if (labelTemplates[templateKey]) {
      const template = labelTemplates[templateKey]
      setLabelConfig(prev => ({
        ...prev,
        ...template,
        companyName: prev.companyName || 'Barcode Manager', // Keep current company name
        title: template.title || prev.title || 'Sample Product',
        subtitle: template.subtitle || prev.subtitle || '',
        barcode: template.barcode || prev.barcode || 'SAMPLE-CODE',
        barcodeType: template.barcodeType || prev.barcodeType || 'code128',
        customFields: template.customFields || prev.customFields || [],
        fontSettings: {
          ...prev.fontSettings,
          ...template.fontSettings
        },
        styleSettings: {
          ...prev.styleSettings,
          ...template.styleSettings
        },
        barcodeSettings: {
          ...prev.barcodeSettings,
          ...template.barcodeSettings
        }
      }))
      setSelectedTemplate(templateKey)

      resetLayout()
    }
  }

  const loadSavedTemplate = async (templateId) => {
    if (!templateId) return
    try {
      const template = templates.find(t => t.id === parseInt(templateId))
      if (template) {
        // Handle both direct template and template_data formats
        const templateData = template.template_data || template
        
        setLabelConfig(prev => ({
          ...prev,
          width: templateData.width || prev.width,
          height: templateData.height || prev.height,
          companyName: templateData.companyName || prev.companyName || 'Barcode Manager',
          title: templateData.title || prev.title || 'Sample Product',
          subtitle: templateData.subtitle || prev.subtitle || '',
          barcode: templateData.barcode || prev.barcode || 'SAMPLE-CODE',
          barcodeType: templateData.barcodeType || prev.barcodeType || 'code128',
          customFields: templateData.customFields || prev.customFields || [],
          fontSettings: {
            ...prev.fontSettings,
            ...(templateData.fontSettings || {})
          },
          styleSettings: {
            ...prev.styleSettings,
            ...(templateData.styleSettings || {})
          },
          barcodeSettings: {
            ...prev.barcodeSettings,
            ...(templateData.barcodeSettings || {})
          }
        }))
      }
    } catch (error) {
      console.error('Error loading template:', error)
    }
  }

  const setPaperSize = (sizeKey) => {
    if (paperSizes[sizeKey]) {
      const size = paperSizes[sizeKey]
      const newWidth = size.widthPx || size.width || 400
      const newHeight = size.heightPx || size.height || 300
      
      // Gagamitin na natin yung Auto-Scale function dito imbes na standard na width at height lang!
      setLabelConfig(prev => autoScaleConfig(prev, newWidth, newHeight))
      setSelectedPaperSize(sizeKey)

      resetLayout()
    }
  }

  const handlePrintClick = async () => {
    const canvas = canvasRef.current
    if (!canvas) return

    setShowPrintModal(true)

    // ITO ANG FIX PARA HINDI LUMAGPAS: I-convert ang virtual canvas size (e.g. 400x300)
    // papunta sa EXACT printer dots (e.g. 203 DPI) para sumakto sa millimeter ng papel.
    const createExactPrinterImage = (sourceCanvas) => {
      // Kunin natin ang MM ng papel na sinelect ng user based sa exportDPI
      const scaleFactor = exportDPI / 96; // I-scale natin sa tamang DPI ng printer
      const printCanvas = document.createElement('canvas');
      
      // I-set ang exact pixel size para sa printer
      printCanvas.width = Math.round(sourceCanvas.width * scaleFactor);
      printCanvas.height = Math.round(sourceCanvas.height * scaleFactor);
      
      const pCtx = printCanvas.getContext('2d');
      // I-draw ang original canvas na naka-scale nang tama sa buong papel
      pCtx.scale(scaleFactor, scaleFactor);
      pCtx.drawImage(sourceCanvas, 0, 0);
      
      return printCanvas.toDataURL('image/png');
    }

    // Kung hindi naka-sequence, isang papel lang
    if (!labelConfig.isSequenceEnabled) {
      setPreviewImages([createExactPrinterImage(canvas)])
      return;
    }

    // Kung naka-sequence, i-loop at i-generate lahat
    setIsPreparingPreview(true)
    setPreviewImages([]) 
    
    let currentSeq = labelConfig.sequenceCurrent || 1
    const totalSeq = labelConfig.sequenceTotal || 10
    const originalSeq = currentSeq 
    const images = []

    for (let i = currentSeq; i <= totalSeq; i++) {
      await new Promise(resolve => {
        setLabelConfig(prev => ({ ...prev, sequenceCurrent: i }))
        setTimeout(() => {
          const currentCanvas = canvasRef.current
          if (currentCanvas) {
            // Gamitin ang function dito para EXAKTO ang size ng bawat batch
            images.push(createExactPrinterImage(currentCanvas))
          }
          resolve()
        }, 350) 
      })
    }

    setLabelConfig(prev => ({ ...prev, sequenceCurrent: originalSeq }))
    setPreviewImages(images)
    setIsPreparingPreview(false)
  }

  // 2. Pag-click ng Confirm Print: I-print at ipakita ang Audit Trail
  const executePrint = async () => {
    setIsPrinting(true)
    setAuditLogs([])

    const addLog = (message) => {
      setAuditLogs(prev => [...prev, `${new Date().toLocaleTimeString()} - ${message}`])
    }

    try {
      addLog(`Starting Print Job: ${previewImages.length} labels queued.`)
      addLog('Connecting to internal print engine...')

      // Dahil na-generate na natin lahat kanina sa preview, 
      // gagawa na lang tayo ng pseudo-delay sa audit trail para makita ng user ang progress
      for (let i = 0; i < previewImages.length; i++) {
        await new Promise(resolve => setTimeout(resolve, 200)) // Mabilis na delay per log
        addLog(`Sending label ${i + 1} of ${previewImages.length} to spooler...`)
      }

      addLog('Transmitting data to printer...')

      if (window.api && window.api.printLabels) {
        // Ipadala ang buong array ng images sa Electron
        await window.api.printLabels(previewImages)
        addLog('✅ Batch print job completed successfully.')
      } else {
        addLog('⚠️ IPC "printLabels" not found. Simulated only.')
      }

      setTimeout(() => {
        setIsPrinting(false)
        setShowPrintModal(false) // Isara ang preview pagkatapos mag-print
      }, 3500)

    } catch (error) {
      console.error('Print error:', error)
      addLog(`❌ Error: ${error.message}`)
      setTimeout(() => setIsPrinting(false), 5000)
    }
  }

  const saveTemplate = async () => {
    if (!templateName.trim()) {
      alert('Please enter a template name')
      return
    }

    try {
      const payload = {
        name: templateName,
        description: templateDescription,
        templateData: {
          ...labelConfig
        }
      }
      
      await api.saveTemplate(payload)
      alert('Template saved successfully!')
      setShowTemplateSave(false)
      setTemplateName('')
      setTemplateDescription('')
      loadTemplates()
    } catch (error) {
      console.error('Error saving template:', error)
      alert('Error saving template')
    }
  }

  const handleMouseDown = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    for (const [key, box] of Object.entries(hitBoxes.current)) {
      if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
        // BAGO: I-check kung naka-lock ang SPECIFIC element na na-click
        if (labelConfig.lockedElements && labelConfig.lockedElements[key]) {
          return; // Tumigil dito, wag i-drag dahil naka-lock
        }
        setDragState({ isDragging: true, target: key, startX: x, startY: y });
        return; 
      }
    }
  }

  const handleMouseMove = (e) => {
    if (!dragState.isDragging || !dragState.target) return;

    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    // Alamin kung gaano kalayo ang ginilas ng mouse (Delta X at Y)
    const dx = x - dragState.startX;
    const dy = y - dragState.startY;

    // I-update ang setting depende kung ano ang hawak
    if (dragState.target === 'qrcode') {
      updateQrCodeSettings('x', (labelConfig.qrCodeSettings.x || 0) + dx);
      updateQrCodeSettings('y', (labelConfig.qrCodeSettings.y || 0) + dy);
    } else if (dragState.target === 'barcode') {
      updateBarcodeSettings('x', (labelConfig.barcodeSettings.x || 0) + dx);
      updateBarcodeSettings('y', (labelConfig.barcodeSettings.y || 0) + dy);
    } else if (dragState.target === 'sequence') {
      setLabelConfig(prev => ({ 
        ...prev, 
        sequenceX: (prev.sequenceX || 0) + dx, 
        sequenceY: (prev.sequenceY || 0) + dy 
      }));
    }
    else if (dragState.target === 'company') {
      setLabelConfig(prev => ({ ...prev, companyOffset: { x: (prev.companyOffset?.x || 0) + dx, y: (prev.companyOffset?.y || 0) + dy }}));
    } else if (dragState.target === 'title') {
      setLabelConfig(prev => ({ ...prev, titleOffset: { x: (prev.titleOffset?.x || 0) + dx, y: (prev.titleOffset?.y || 0) + dy }}));
    } else if (dragState.target === 'subtitle') {
      setLabelConfig(prev => ({ ...prev, subtitleOffset: { x: (prev.subtitleOffset?.x || 0) + dx, y: (prev.subtitleOffset?.y || 0) + dy }}));
    } else if (dragState.target === 'customFields') {
      setLabelConfig(prev => ({ ...prev, customFieldsOffset: { x: (prev.customFieldsOffset?.x || 0) + dx, y: (prev.customFieldsOffset?.y || 0) + dy }}));
    }

    // I-update ang start reference para sa susunod na galaw
    setDragState(prev => ({ ...prev, startX: x, startY: y }));
  }

  const handleMouseUp = () => {
    setDragState({ isDragging: false, target: null, startX: 0, startY: 0 });
  }
  const toggleLock = (elementKey) => {
    setLabelConfig(prev => ({
      ...prev,
      lockedElements: {
        ...(prev.lockedElements || {}),
        [elementKey]: !(prev.lockedElements?.[elementKey])
      }
    }));
  }

  // Maliit na button na ilalagay natin sa bawat section
  const LockButton = ({ elementKey }) => {
    const isLocked = labelConfig.lockedElements?.[elementKey];
    return (
      <button
        onClick={() => toggleLock(elementKey)}
        className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
          isLocked ? 'bg-red-100 text-red-700 border border-red-200' : 'bg-gray-100 text-gray-500 border border-gray-200 hover:bg-gray-200'
        }`}
        title={isLocked ? "Unlock position" : "Lock position"}
      >
        {isLocked ? '🔒 LOCKED' : '🔓 UNLLOCK'}
      </button>
    );
  }

  useEffect(() => {
    loadProducts()
    loadTemplates()
  }, [])

  useEffect(() => {
    renderLabel()
  }, [labelConfig])

  return (
    <>
    <div className="h-full bg-gradient-to-br from-gray-50 to-gray-100 p-6">
      {/* Modern Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
              Label Designer
            </h2>
            <p className="text-gray-600 mt-1">Create professional labels with advanced customization</p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={handlePrintClick}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors flex items-center gap-2"
            >
              🖨️ Print
            </button>
            <div className="flex gap-2">
              <button
                onClick={handlePrintClick}
                className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium transition-colors flex items-center gap-2"
              >
                📥 Export {selectedExportFormat}
              </button>
              
              {exportFormats[selectedExportFormat]?.thermalOptimized && (
                <div className="px-3 py-2 bg-blue-100 text-blue-700 rounded-lg text-sm font-medium flex items-center gap-1">
                  🖨️ Thermal Ready
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-12 gap-6 h-[calc(100vh-200px)]">
        
        {/* Settings Sidebar */}
        <div className="col-span-4 space-y-4 overflow-y-auto pr-2">
        
          {/* Quick Templates */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center mb-4">
              <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center mr-3">
                <span className="text-purple-600">🎨</span>
              </div>
              <h3 className="text-lg font-semibold text-gray-900">Templates</h3>
            </div>
            
            <div className="space-y-3">
              <select
                value={selectedTemplate}
                onChange={(e) => loadTemplate(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 transition-colors"
              >
                {Object.entries(labelTemplates).map(([key, template]) => (
                  <option key={key} value={key}>{template.name}</option>
                ))}
              </select>
              
              <select
                value={selectedPaperSize}
                onChange={(e) => setPaperSize(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 transition-colors"
              >
                {Object.entries(paperSizes).map(([key, size]) => (
                  <option key={key} value={key}>{size.name}</option>
                ))}
              </select>
              
              {templates.length > 0 && (
                <select
                  value=""
                  onChange={(e) => loadSavedTemplate(e.target.value)}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 transition-colors"
                >
                  <option value="">Load Saved Template...</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>{template.name}</option>
                  ))}
                </select>
              )}

              <button
                onClick={() => setShowTemplateSave(!showTemplateSave)}
                className="w-full px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-medium transition-colors"
              >
                💾 Save as Template
              </button>
            </div>
          </div>

          {/* Printer Configuration */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center">
                <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center mr-3">
                  <span className="text-blue-600">🖨️</span>
                </div>
                <h3 className="text-lg font-semibold text-gray-900">Printer Settings</h3>
              </div>
              <button
                onClick={() => setShowAdvancedSettings(!showAdvancedSettings)}
                className="text-blue-600 hover:text-blue-700 text-sm font-medium"
              >
                {showAdvancedSettings ? 'Simple' : 'Advanced'}
              </button>
            </div>
            
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Printer Model</label>
                <select
                  value={selectedPrinter}
                  onChange={(e) => {
                    setSelectedPrinter(e.target.value)
                    const printer = printerConfigs[e.target.value]
                    if (printer && printer.dpi) {
                      setExportDPI(printer.dpi)
                      if (printer.supportedFormats && printer.supportedFormats.length > 0) {
                        setSelectedExportFormat(printer.supportedFormats[0])
                      }
                    }
                  }}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                >
                  {Object.entries(printerConfigs).map(([key, config]) => (
                    <option key={key} value={key}>{config.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Paper Type</label>
                <select
                  value={selectedPaperType}
                  onChange={(e) => setSelectedPaperType(e.target.value)}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                >
                  {Object.entries(paperTypes).map(([key, type]) => (
                    <option key={key} value={key}>{type.name}</option>
                  ))}
                </select>
                <p className="text-xs text-gray-500 mt-1">{paperTypes[selectedPaperType]?.recommended}</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Export Format</label>
                <select
                  value={selectedExportFormat}
                  onChange={(e) => setSelectedExportFormat(e.target.value)}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                >
                  {Object.entries(exportFormats).map(([key, format]) => (
                    <option key={key} value={key}>{format.name}</option>
                  ))}
                </select>
                <p className="text-xs text-gray-500 mt-1">{exportFormats[selectedExportFormat]?.description}</p>
              </div>

              {showAdvancedSettings && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Resolution (DPI)</label>
                    <select
                      value={exportDPI}
                      onChange={(e) => setExportDPI(parseInt(e.target.value))}
                      className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                    >
                      {exportFormats[selectedExportFormat]?.dpiOptions?.map((dpi) => (
                        <option key={dpi} value={dpi}>{dpi} DPI</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Rotation</label>
                    <select
                      value={labelRotation}
                      onChange={(e) => setLabelRotation(parseInt(e.target.value))}
                      className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                    >
                      {printerConfigs[selectedPrinter]?.rotationAngles?.map((angle) => (
                        <option key={angle} value={angle}>{angle}°</option>
                      ))}
                    </select>
                  </div>

                  <div className="mt-4 p-3 bg-blue-50 rounded-lg">
                    <h4 className="text-sm font-medium text-blue-900 mb-2">Printer Specifications</h4>
                    <div className="text-xs text-blue-700 space-y-1">
                      <p><strong>Max Width:</strong> {printerConfigs[selectedPrinter]?.maxWidthMm}mm ({printerConfigs[selectedPrinter]?.maxWidthInches}")</p>
                      <p><strong>Resolution:</strong> {printerConfigs[selectedPrinter]?.dpi} DPI</p>
                      {printerConfigs[selectedPrinter]?.specifications?.printSpeed && (
                        <p><strong>Speed:</strong> {printerConfigs[selectedPrinter].specifications.printSpeed}</p>
                      )}
                      {printerConfigs[selectedPrinter]?.supportedFormats && (
                        <p><strong>Formats:</strong> {printerConfigs[selectedPrinter].supportedFormats.join(', ')}</p>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Content Settings */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center mb-4">
              <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center mr-3">
                <span className="text-blue-600">📝</span>
              </div>
              <h3 className="text-lg font-semibold text-gray-900">Content</h3>
            </div>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Company Name</label>
                <LockButton elementKey="company" />
                <input
                  type="text"
                  value={labelConfig.companyName || ''}
                  onChange={(e) => setLabelConfig(prev => ({ ...prev, companyName: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                  placeholder="Your Company Name"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Product Title</label>
                <LockButton elementKey="title" />
                <input
                  type="text"
                  value={labelConfig.title || ''}
                  onChange={(e) => setLabelConfig(prev => ({ ...prev, title: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                  placeholder="Product Name"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Subtitle</label>
                <LockButton elementKey="subtitle" />
                <input
                  type="text"
                  value={labelConfig.subtitle || ''}
                  onChange={(e) => setLabelConfig(prev => ({ ...prev, subtitle: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                  placeholder="SKU or additional info"
                />
              </div>

              {/* Product Selection */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Load Product Data</label>
                <select
                  value={selectedProduct}
                  onChange={(e) => loadProductData(e.target.value)}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                >
                  <option value="">Select a product...</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name} - {product.sku}
                    </option>
                  ))}
                </select>
              </div>

              {/* Custom Fields */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-sm font-medium text-gray-700">Custom Fields</label>
                  <LockButton elementKey="customFields" />
                  <button
                    onClick={() => addCustomField()}
                    className="px-2 py-1 bg-blue-100 hover:bg-blue-200 text-blue-700 rounded text-xs font-medium transition-colors"
                  >
                    + Add
                  </button>
                </div>
                
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {labelConfig.customFields.map((field, index) => (
                    <div key={index} className="flex gap-2">
                      <input
                        type="text"
                        value={field.label || ''}
                        onChange={(e) => updateCustomField(index, 'label', e.target.value)}
                        placeholder="Label"
                        className="w-20 px-2 py-1.5 border border-gray-300 rounded-md text-sm focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                      />
                      <input
                        type="text"
                        value={field.value || ''}
                        onChange={(e) => updateCustomField(index, 'value', e.target.value)}
                        placeholder="Value"
                        className="flex-1 min-w-0 px-2 py-1.5 border border-gray-300 rounded-md text-sm focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                      />
                      <button
                        onClick={() => removeCustomField(index)}
                        className="w-8 h-8 flex items-center justify-center bg-red-100 hover:bg-red-200 text-red-700 rounded-md text-sm font-medium transition-colors flex-shrink-0"
                        title="Remove field"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-gray-200">
                <div className="flex items-center justify-between mb-3">
                  <label className="block text-sm font-medium text-gray-700">Batch / Sequence Printing</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="enableSequence"
                      checked={labelConfig.isSequenceEnabled || false}
                      onChange={(e) => setLabelConfig(prev => ({ ...prev, isSequenceEnabled: e.target.checked }))}
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <label htmlFor="enableSequence" className="text-xs font-medium text-gray-600">Enable (e.g. 1/10)</label>
                  </div>
                </div>

                {labelConfig.isSequenceEnabled && (
                  <div className="grid grid-cols-2 gap-3 p-4 bg-blue-50 rounded-lg border border-blue-100">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Start / Current</label>
                      <input
                        type="number"
                        value={labelConfig.sequenceCurrent || 1}
                        onChange={(e) => setLabelConfig(prev => ({ ...prev, sequenceCurrent: parseInt(e.target.value) || 1 }))}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 text-sm"
                        min="1"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Total Limit</label>
                      <input
                        type="number"
                        value={labelConfig.sequenceTotal || 10}
                        onChange={(e) => setLabelConfig(prev => ({ ...prev, sequenceTotal: parseInt(e.target.value) || 10 }))}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 text-sm"
                        min="1"
                      />
                    </div>
                    <div className="col-span-2 flex items-center gap-2 mt-1">
                      <label className="text-xs font-medium text-gray-700">Prefix Text:</label>
                      <input
                        type="text"
                        value={labelConfig.sequencePrefix || 'Box '}
                        onChange={(e) => setLabelConfig(prev => ({ ...prev, sequencePrefix: e.target.value }))}
                        className="flex-1 px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-blue-500"
                        placeholder="e.g. Box, Item, Part"
                      />
                    </div>
                    <div className="col-span-2 border-t border-blue-200 pt-3 mt-2">
                      <h4 className="text-xs font-medium text-gray-800 mb-2">Move Position</h4>
                      <div className="grid grid-cols-2 gap-4 items-center">
                        {/* Direction Arrow Buttons */}
                        <div className="flex justify-center">
                          <div className="grid grid-cols-3 gap-1 w-24">
                            <div></div>
                            <button onClick={() => setLabelConfig(prev => ({ ...prev, sequenceY: (prev.sequenceY || 0) - 5 }))} className="px-1 py-1 bg-white hover:bg-gray-100 rounded text-xs border border-blue-200" title="Up">↑</button>
                            <div></div>
                            
                            <button onClick={() => setLabelConfig(prev => ({ ...prev, sequenceX: (prev.sequenceX || 0) - 5 }))} className="px-1 py-1 bg-white hover:bg-gray-100 rounded text-xs border border-blue-200" title="Left">←</button>
                            <button onClick={() => setLabelConfig(prev => ({ ...prev, sequenceX: 0, sequenceY: 0 }))} className="px-1 py-1 bg-blue-100 hover:bg-blue-200 text-blue-700 rounded text-[10px] font-bold border border-blue-200" title="Reset">⌖</button>
                            <button onClick={() => setLabelConfig(prev => ({ ...prev, sequenceX: (prev.sequenceX || 0) + 5 }))} className="px-1 py-1 bg-white hover:bg-gray-100 rounded text-xs border border-blue-200" title="Right">→</button>
                            
                            <div></div>
                            <button onClick={() => setLabelConfig(prev => ({ ...prev, sequenceY: (prev.sequenceY || 0) + 5 }))} className="px-1 py-1 bg-white hover:bg-gray-100 rounded text-xs border border-blue-200" title="Down">↓</button>
                            <div></div>
                          </div>
                        </div>

                        {/* Fine Offset Inputs */}
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <label className="text-[10px] font-medium text-gray-700 w-8">X Axis</label>
                            <input
                              type="number"
                              value={labelConfig.sequenceX || 0}
                              onChange={(e) => setLabelConfig(prev => ({ ...prev, sequenceX: parseInt(e.target.value) || 0 }))}
                              className="w-full px-2 py-1 border border-blue-200 rounded text-xs focus:ring-1 focus:ring-blue-500"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="text-[10px] font-medium text-gray-700 w-8">Y Axis</label>
                            <input
                              type="number"
                              value={labelConfig.sequenceY || 0}
                              onChange={(e) => setLabelConfig(prev => ({ ...prev, sequenceY: parseInt(e.target.value) || 0 }))}
                              className="w-full px-2 py-1 border border-blue-200 rounded text-xs focus:ring-1 focus:ring-blue-500"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="col-span-2 text-xs font-semibold text-blue-800 bg-blue-100 p-2 rounded text-center mt-2">
                      Preview: {labelConfig.sequencePrefix || ''}{labelConfig.sequenceCurrent || 1}/{labelConfig.sequenceTotal || 10}
                    </div>
                  </div>
                )}
              </div>

            </div>
          </div>

          {/* Barcode Settings */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center mb-4">
              <div className="w-8 h-8 bg-orange-100 rounded-lg flex items-center justify-center mr-3">
                <span className="text-orange-600">📊</span>
              </div>
              <h3 className="text-lg font-semibold text-gray-900">Barcode</h3>
            </div>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Barcode Value</label>
                <LockButton elementKey="barcode" />
                <textarea
                  value={labelConfig.barcode || ''}
                  onChange={(e) => setLabelConfig(prev => ({ ...prev, barcode: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors resize-y min-h-[42px]"
                  placeholder="Enter barcode value"
                  rows="1"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Barcode Type</label>
                <select
                  value={labelConfig.barcodeType}
                  onChange={(e) => setLabelConfig(prev => ({ ...prev, barcodeType: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors"
                >
                  <option value="code128">Code 128</option>
                  <option value="ean13">EAN-13</option>
                  <option value="upca">UPC-A</option>
                  <option value="qrcode">QR Code</option>
                  <option value="pdf417">PDF417</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Width</label>
                  <input
                    type="number"
                    min="100"
                    max="400"
                    value={labelConfig.barcodeSettings.width}
                    onChange={(e) => updateBarcodeSettings('width', parseInt(e.target.value))}
                    className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Height</label>
                  <input
                    type="number"
                    min="30"
                    max="100"
                    value={labelConfig.barcodeSettings.height}
                    onChange={(e) => updateBarcodeSettings('height', parseInt(e.target.value))}
                    className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-orange-500"
                  />
                </div>
                <div className="flex items-end">
                  <label className="flex items-center pb-1.5">
                    <input
                      type="checkbox"
                      checked={labelConfig.barcodeSettings.showText}
                      onChange={(e) => updateBarcodeSettings('showText', e.target.checked)}
                      className="mr-1"
                    />
                    <span className="text-xs font-medium text-gray-700">Text</span>
                  </label>
                </div>
              </div>

              {/* Barcode Position Controls */}
              <div className="border-t border-gray-200 pt-4 mt-4">
                <h4 className="text-sm font-medium text-gray-800 mb-3">Position</h4>
                <div className="space-y-3">
                  {/* Direction Buttons */}
                  <div className="flex items-center justify-center">
                    <div className="grid grid-cols-3 gap-1 w-32">
                      {/* Top Row */}
                      <div></div>
                      <button
                        onClick={() => updateBarcodeSettings('y', (labelConfig.barcodeSettings.y || 0) - 5)}
                        className="px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded text-xs font-medium transition-colors"
                        title="Move Up"
                      >
                        ↑
                      </button>
                      <div></div>
                      
                      {/* Middle Row */}
                      <button
                        onClick={() => updateBarcodeSettings('x', (labelConfig.barcodeSettings.x || 0) - 5)}
                        className="px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded text-xs font-medium transition-colors"
                        title="Move Left"
                      >
                        ←
                      </button>
                      <button
                        onClick={() => {
                          updateBarcodeSettings('x', 0)
                          updateBarcodeSettings('y', 0)
                        }}
                        className="px-2 py-1 bg-blue-100 hover:bg-blue-200 text-blue-700 rounded text-xs font-medium transition-colors"
                        title="Center"
                      >
                        ⌖
                      </button>
                      <button
                        onClick={() => updateBarcodeSettings('x', (labelConfig.barcodeSettings.x || 0) + 5)}
                        className="px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded text-xs font-medium transition-colors"
                        title="Move Right"
                      >
                        →
                      </button>
                      
                      {/* Bottom Row */}
                      <div></div>
                      <button
                        onClick={() => updateBarcodeSettings('y', (labelConfig.barcodeSettings.y || 0) + 5)}
                        className="px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded text-xs font-medium transition-colors"
                        title="Move Down"
                      >
                        ↓
                      </button>
                      <div></div>
                    </div>
                  </div>
                  
                  {/* Fine Position Controls */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">X Offset</label>
                      <input
                        type="number"
                        value={labelConfig.barcodeSettings.x || 0}
                        onChange={(e) => updateBarcodeSettings('x', parseInt(e.target.value) || 0)}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-orange-500"
                        placeholder="0"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Y Offset</label>
                      <input
                        type="number"
                        value={labelConfig.barcodeSettings.y || 0}
                        onChange={(e) => updateBarcodeSettings('y', parseInt(e.target.value) || 0)}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-orange-500"
                        placeholder="0"
                      />
                    </div>
                  </div>
                  
                  <div className="text-xs text-gray-500 text-center">
                    Current: X:{labelConfig.barcodeSettings.x || 0}, Y:{labelConfig.barcodeSettings.y || 0}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* QR Code Settings */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center mb-4">
              <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center mr-3">
                <span className="text-purple-600">🔳</span>
              </div>
              <h3 className="text-lg font-semibold text-gray-900">QR Code</h3>
            </div>
            
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="qrEnabled"
                  checked={labelConfig.qrCodeEnabled}
                  onChange={(e) => setLabelConfig(prev => ({ ...prev, qrCodeEnabled: e.target.checked }))}
                  className="rounded"
                />
                <label htmlFor="qrEnabled" className="text-sm font-medium text-gray-700">Enable QR Code</label>
              </div>
              
              {labelConfig.qrCodeEnabled && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">QR Code Data</label>
                    <LockButton elementKey="qrcode" />
                    <textarea
                      value={labelConfig.qrCode || ''}
                      onChange={(e) => setLabelConfig(prev => ({ ...prev, qrCode: e.target.value }))}
                      className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 transition-colors resize-y min-h-[42px]"
                      placeholder="Enter QR code data (URL, text, etc.)"
                      rows="2"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Width</label>
                      <input
                        type="number"
                        min="50"
                        max="200"
                        value={labelConfig.qrCodeSettings.width}
                        onChange={(e) => updateQrCodeSettings('width', parseInt(e.target.value))}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Height</label>
                      <input
                        type="number"
                        min="50"
                        max="200"
                        value={labelConfig.qrCodeSettings.height}
                        onChange={(e) => updateQrCodeSettings('height', parseInt(e.target.value))}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Position</label>
                      <select
                        value={labelConfig.qrCodeSettings.position}
                        onChange={(e) => updateQrCodeSettings('position', e.target.value)}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500"
                      >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                    </div>
                  </div>

                  {/* QR Code Position Controls */}
                  <div className="border-t border-gray-200 pt-4 mt-4">
                    <h4 className="text-sm font-medium text-gray-800 mb-3">Position</h4>
                    <div className="space-y-3">
                      {/* Direction Buttons */}
                      <div className="flex items-center justify-center">
                        <div className="grid grid-cols-3 gap-1 w-32">
                          {/* Top Row */}
                          <div></div>
                          <button
                            onClick={() => updateQrCodeSettings('y', (labelConfig.qrCodeSettings.y || 0) - 5)}
                            className="px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded text-xs font-medium transition-colors"
                            title="Move Up"
                          >
                            ↑
                          </button>
                          <div></div>
                          
                          {/* Middle Row */}
                          <button
                            onClick={() => updateQrCodeSettings('x', (labelConfig.qrCodeSettings.x || 0) - 5)}
                            className="px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded text-xs font-medium transition-colors"
                            title="Move Left"
                          >
                            ←
                          </button>
                          <button
                            onClick={() => {
                              updateQrCodeSettings('x', 0)
                              updateQrCodeSettings('y', 0)
                            }}
                            className="px-2 py-1 bg-purple-100 hover:bg-purple-200 text-purple-700 rounded text-xs font-medium transition-colors"
                            title="Center"
                          >
                            ⌖
                          </button>
                          <button
                            onClick={() => updateQrCodeSettings('x', (labelConfig.qrCodeSettings.x || 0) + 5)}
                            className="px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded text-xs font-medium transition-colors"
                            title="Move Right"
                          >
                            →
                          </button>
                          
                          {/* Bottom Row */}
                          <div></div>
                          <button
                            onClick={() => updateQrCodeSettings('y', (labelConfig.qrCodeSettings.y || 0) + 5)}
                            className="px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded text-xs font-medium transition-colors"
                            title="Move Down"
                          >
                            ↓
                          </button>
                          <div></div>
                        </div>
                      </div>
                      
                      {/* Fine Position Controls */}
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">X Offset</label>
                          <input
                            type="number"
                            value={labelConfig.qrCodeSettings.x || 0}
                            onChange={(e) => updateQrCodeSettings('x', parseInt(e.target.value) || 0)}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500"
                            placeholder="0"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Y Offset</label>
                          <input
                            type="number"
                            value={labelConfig.qrCodeSettings.y || 0}
                            onChange={(e) => updateQrCodeSettings('y', parseInt(e.target.value) || 0)}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500"
                            placeholder="0"
                          />
                        </div>
                      </div>
                      
                      <div className="text-xs text-gray-500 text-center">
                        Current: X:{labelConfig.qrCodeSettings.x || 0}, Y:{labelConfig.qrCodeSettings.y || 0}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Product Photo Settings */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center mb-4">
              <div className="w-8 h-8 bg-indigo-100 rounded-lg flex items-center justify-center mr-3">
                <span className="text-indigo-600">🖼️</span>
              </div>
              <h3 className="text-lg font-semibold text-gray-900">Product Photo</h3>
            </div>
            
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="photoEnabled"
                  checked={labelConfig.photoEnabled}
                  onChange={(e) => setLabelConfig(prev => ({ ...prev, photoEnabled: e.target.checked }))}
                  className="rounded"
                />
                <label htmlFor="photoEnabled" className="text-sm font-medium text-gray-700">Enable Product Photo</label>
              </div>
              
              {labelConfig.photoEnabled && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Photo Upload</label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files[0]
                        if (file) {
                          const reader = new FileReader()
                          reader.onload = (event) => {
                            setLabelConfig(prev => ({ ...prev, productPhoto: event.target.result }))
                          }
                          reader.readAsDataURL(file)
                        }
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                    />
                    {labelConfig.productPhoto && (
                      <div className="mt-2">
                        <img 
                          src={labelConfig.productPhoto} 
                          alt="Product preview" 
                          className="w-16 h-16 object-cover rounded border"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Width</label>
                      <input
                        type="number"
                        min="50"
                        max="200"
                        value={labelConfig.photoSettings.width}
                        onChange={(e) => updatePhotoSettings('width', parseInt(e.target.value))}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Height</label>
                      <input
                        type="number"
                        min="50"
                        max="200"
                        value={labelConfig.photoSettings.height}
                        onChange={(e) => updatePhotoSettings('height', parseInt(e.target.value))}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Position</label>
                      <select
                        value={labelConfig.photoSettings.position}
                        onChange={(e) => updatePhotoSettings('position', e.target.value)}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-indigo-500"
                      >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Typography Settings */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center mb-5">
              <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center mr-3">
                <span className="text-green-600">🅰️</span>
              </div>
              <h3 className="text-lg font-semibold text-gray-900">Typography</h3>
            </div>
            
            <div className="space-y-4 h-[400px] overflow-y-auto pr-2">
              
              {/* 1. Company Name Font */}
              <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                <h4 className="text-sm font-medium text-gray-800 mb-2">Company Name Font</h4>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={labelConfig.fontSettings.companyFont?.family || 'Arial'}
                    onChange={(e) => updateFontSetting('companyFont', 'family', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  >
                    <option value="Arial">Arial</option>
                    <option value="Times New Roman">Times New Roman</option>
                    <option value="Courier New">Courier New</option>
                    <option value="Helvetica">Helvetica</option>
                  </select>
                  <input
                    type="number" min="8" max="200"
                    value={labelConfig.fontSettings.companyFont?.size || 18}
                    onChange={(e) => updateFontSetting('companyFont', 'size', parseInt(e.target.value))}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  />
                  <select
                    value={labelConfig.fontSettings.companyFont?.weight || 'bold'}
                    onChange={(e) => updateFontSetting('companyFont', 'weight', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  >
                    <option value="normal">Normal</option>
                    <option value="bold">Bold</option>
                  </select>
                  <input
                    type="color"
                    value={labelConfig.fontSettings.companyFont?.color || '#000000'}
                    onChange={(e) => updateFontSetting('companyFont', 'color', e.target.value)}
                    className="w-full h-8 border border-gray-300 rounded cursor-pointer bg-white"
                  />
                </div>
              </div>

              {/* 2. Title Font */}
              <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                <h4 className="text-sm font-medium text-gray-800 mb-2">Product Title Font</h4>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={labelConfig.fontSettings.titleFont.family}
                    onChange={(e) => updateFontSetting('titleFont', 'family', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  >
                    <option value="Arial">Arial</option>
                    <option value="Times New Roman">Times New Roman</option>
                    <option value="Courier New">Courier New</option>
                    <option value="Helvetica">Helvetica</option>
                  </select>
                  <input
                    type="number" min="8" max="200"
                    value={labelConfig.fontSettings.titleFont.size}
                    onChange={(e) => updateFontSetting('titleFont', 'size', parseInt(e.target.value))}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  />
                  <select
                    value={labelConfig.fontSettings.titleFont.weight}
                    onChange={(e) => updateFontSetting('titleFont', 'weight', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  >
                    <option value="normal">Normal</option>
                    <option value="bold">Bold</option>
                  </select>
                  <input
                    type="color"
                    value={labelConfig.fontSettings.titleFont.color}
                    onChange={(e) => updateFontSetting('titleFont', 'color', e.target.value)}
                    className="w-full h-8 border border-gray-300 rounded cursor-pointer bg-white"
                  />
                </div>
              </div>

              {/* 3. Subtitle Font */}
              <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                <h4 className="text-sm font-medium text-gray-800 mb-2">Subtitle Font</h4>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={labelConfig.fontSettings.subtitleFont.family}
                    onChange={(e) => updateFontSetting('subtitleFont', 'family', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  >
                    <option value="Arial">Arial</option>
                    <option value="Times New Roman">Times New Roman</option>
                    <option value="Courier New">Courier New</option>
                  </select>
                  <input
                    type="number" min="6" max="200"
                    value={labelConfig.fontSettings.subtitleFont.size}
                    onChange={(e) => updateFontSetting('subtitleFont', 'size', parseInt(e.target.value))}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  />
                  <select
                    value={labelConfig.fontSettings.subtitleFont.weight}
                    onChange={(e) => updateFontSetting('subtitleFont', 'weight', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  >
                    <option value="normal">Normal</option>
                    <option value="bold">Bold</option>
                  </select>
                  <input
                    type="color"
                    value={labelConfig.fontSettings.subtitleFont.color}
                    onChange={(e) => updateFontSetting('subtitleFont', 'color', e.target.value)}
                    className="w-full h-8 border border-gray-300 rounded cursor-pointer bg-white"
                  />
                </div>
              </div>

              {/* 4. Custom Fields Font */}
              <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                <h4 className="text-sm font-medium text-gray-800 mb-2">Custom Fields Font</h4>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={labelConfig.fontSettings.fieldFont.family}
                    onChange={(e) => updateFontSetting('fieldFont', 'family', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  >
                    <option value="Arial">Arial</option>
                    <option value="Times New Roman">Times New Roman</option>
                    <option value="Courier New">Courier New</option>
                  </select>
                  <input
                    type="number" min="6" max="200"
                    value={labelConfig.fontSettings.fieldFont.size}
                    onChange={(e) => updateFontSetting('fieldFont', 'size', parseInt(e.target.value))}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  />
                  <select
                    value={labelConfig.fontSettings.fieldFont.weight}
                    onChange={(e) => updateFontSetting('fieldFont', 'weight', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  >
                    <option value="normal">Normal</option>
                    <option value="bold">Bold</option>
                  </select>
                  <input
                    type="color"
                    value={labelConfig.fontSettings.fieldFont.color}
                    onChange={(e) => updateFontSetting('fieldFont', 'color', e.target.value)}
                    className="w-full h-8 border border-gray-300 rounded cursor-pointer bg-white"
                  />
                </div>
              </div>

              {/* 5. Barcode Text Font */}
              <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                <h4 className="text-sm font-medium text-gray-800 mb-2">Barcode Text Font</h4>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={labelConfig.fontSettings.barcodeTextFont?.family || 'Arial'}
                    onChange={(e) => updateFontSetting('barcodeTextFont', 'family', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  >
                    <option value="Arial">Arial</option>
                    <option value="Times New Roman">Times New Roman</option>
                    <option value="Courier New">Courier New</option>
                  </select>
                  <input
                    type="number" min="6" max="200"
                    value={labelConfig.fontSettings.barcodeTextFont?.size || 14}
                    onChange={(e) => updateFontSetting('barcodeTextFont', 'size', parseInt(e.target.value))}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  />
                  <select
                    value={labelConfig.fontSettings.barcodeTextFont?.weight || 'bold'}
                    onChange={(e) => updateFontSetting('barcodeTextFont', 'weight', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  >
                    <option value="normal">Normal</option>
                    <option value="bold">Bold</option>
                  </select>
                  <input
                    type="color"
                    value={labelConfig.fontSettings.barcodeTextFont?.color || '#000000'}
                    onChange={(e) => updateFontSetting('barcodeTextFont', 'color', e.target.value)}
                    className="w-full h-8 border border-gray-300 rounded cursor-pointer bg-white"
                  />
                </div>
              </div>

              {/* 6. Sequence / Batch Number Font */}
              <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                <h4 className="text-sm font-medium text-gray-800 mb-2">Batch / Sequence Font</h4>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={labelConfig.fontSettings.sequenceFont?.family || 'Arial'}
                    onChange={(e) => updateFontSetting('sequenceFont', 'family', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  >
                    <option value="Arial">Arial</option>
                    <option value="Times New Roman">Times New Roman</option>
                    <option value="Courier New">Courier New</option>
                  </select>
                  <input
                    type="number" min="6" max="200"
                    value={labelConfig.fontSettings.sequenceFont?.size || 20}
                    onChange={(e) => updateFontSetting('sequenceFont', 'size', parseInt(e.target.value))}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  />
                  <select
                    value={labelConfig.fontSettings.sequenceFont?.weight || 'bold'}
                    onChange={(e) => updateFontSetting('sequenceFont', 'weight', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-green-500 bg-white"
                  >
                    <option value="normal">Normal</option>
                    <option value="bold">Bold</option>
                  </select>
                  <input
                    type="color"
                    value={labelConfig.fontSettings.sequenceFont?.color || '#000000'}
                    onChange={(e) => updateFontSetting('sequenceFont', 'color', e.target.value)}
                    className="w-full h-8 border border-gray-300 rounded cursor-pointer bg-white"
                  />
                </div>
              </div>

            </div>
          </div>

          {/* Style Settings */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center mb-4">
              <div className="w-8 h-8 bg-red-100 rounded-lg flex items-center justify-center mr-3">
                <span className="text-red-600">🎨</span>
              </div>
              <h3 className="text-lg font-semibold text-gray-900">Styling</h3>
            </div>
            
            <div className="space-y-4">
              {/* Label Dimensions */}
              <div className="border border-gray-200 rounded-lg p-4 bg-blue-50">
                <div className="flex justify-between items-center mb-3">
                  <h4 className="text-sm font-bold text-blue-900">Custom Paper Size</h4>
                  <select
                    value={dimensionUnit}
                    onChange={(e) => setDimensionUnit(e.target.value)}
                    className="px-2 py-1 bg-white border border-blue-300 rounded text-xs font-bold text-blue-700 focus:ring-1 focus:ring-blue-500 cursor-pointer"
                  >
                    <option value="mm">Millimeter (mm)</option>
                    <option value="cm">Centimeter (cm)</option>
                    <option value="in">Inches (in)</option>
                    <option value="px">Pixels (px)</option>
                  </select>
                </div>
                
                <div className="grid grid-cols-2 gap-3 mb-3">
                  {/* Width Controls */}
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-blue-800">Width ({dimensionUnit})</label>
                    <input
                      type="number"
                      value={convertPxToUnit(labelConfig.width)}
                      onChange={(e) => {
                        const newPx = convertUnitToPx(e.target.value);
                        setLabelConfig(prev => autoScaleConfig(prev, newPx || 10, prev.height));
                      }}
                      className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500 bg-white"
                      step="any"
                    />
                    <div className="text-[10px] text-blue-600 font-mono">Render: {labelConfig.width}px</div>
                  </div>

                  {/* Height Controls */}
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-blue-800">Height ({dimensionUnit})</label>
                    <input
                      type="number"
                      value={convertPxToUnit(labelConfig.height)}
                      onChange={(e) => {
                        const newPx = convertUnitToPx(e.target.value);
                        setLabelConfig(prev => autoScaleConfig(prev, prev.width, newPx || 10));
                      }}
                      className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500 bg-white"
                      step="any"
                    />
                    <div className="text-[10px] text-blue-600 font-mono">Render: {labelConfig.height}px</div>
                  </div>
                </div>

                {/* BAGO: Quick Size Buttons */}
                <div className="pt-3 border-t border-blue-200">
                  <label className="block text-[10px] font-bold text-blue-800 mb-2 uppercase tracking-wider">Quick Presets</label>
                  <div className="flex flex-wrap gap-2">
                    <button 
                      onClick={() => setLabelConfig(prev => autoScaleConfig(prev, Math.round((80 / 25.4) * exportDPI), Math.round((80 / 25.4) * exportDPI)))}
                      className="px-2 py-1 bg-white border border-blue-300 text-blue-700 hover:bg-blue-100 rounded text-[10px] font-bold transition-colors"
                    >
                      📦 80x80mm (Box)
                    </button>
                    <button 
                      onClick={() => setLabelConfig(prev => autoScaleConfig(prev, Math.round((100 / 25.4) * exportDPI), Math.round((150 / 25.4) * exportDPI)))}
                      className="px-2 py-1 bg-white border border-blue-300 text-blue-700 hover:bg-blue-100 rounded text-[10px] font-bold transition-colors"
                    >
                      🚚 100x150mm (Shipping)
                    </button>
                    <button 
                      onClick={() => setLabelConfig(prev => autoScaleConfig(prev, Math.round((50 / 25.4) * exportDPI), Math.round((25 / 25.4) * exportDPI)))}
                      className="px-2 py-1 bg-white border border-blue-300 text-blue-700 hover:bg-blue-100 rounded text-[10px] font-bold transition-colors"
                    >
                      🏷️ 50x25mm (Tag)
                    </button>
                  </div>
                </div>
              </div>

              {/* Colors */}
              <div className="border border-gray-200 rounded-lg p-3">
                <h4 className="text-sm font-medium text-gray-800 mb-3">Colors</h4>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Background Color</label>
                    <div className="flex gap-2">
                      <input
                        type="color"
                        value={labelConfig.styleSettings.backgroundColor}
                        onChange={(e) => updateStyleSetting('backgroundColor', e.target.value)}
                        className="w-12 h-8 border border-gray-300 rounded cursor-pointer"
                      />
                      <input
                        type="text"
                        value={labelConfig.styleSettings.backgroundColor}
                        onChange={(e) => updateStyleSetting('backgroundColor', e.target.value)}
                        className="flex-1 px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-red-500"
                        placeholder="#FFFFFF"
                      />
                    </div>
                  </div>
                  
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Border Color</label>
                    <div className="flex gap-2">
                      <input
                        type="color"
                        value={labelConfig.styleSettings.borderColor}
                        onChange={(e) => updateStyleSetting('borderColor', e.target.value)}
                        className="w-12 h-8 border border-gray-300 rounded cursor-pointer"
                      />
                      <input
                        type="text"
                        value={labelConfig.styleSettings.borderColor}
                        onChange={(e) => updateStyleSetting('borderColor', e.target.value)}
                        className="flex-1 px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-red-500"
                        placeholder="#000000"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Border & Spacing */}
              <div className="border border-gray-200 rounded-lg p-3">
                <h4 className="text-sm font-medium text-gray-800 mb-3">Border & Spacing</h4>
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Border Width</label>
                      <input
                        type="number"
                        min="0"
                        max="10"
                        value={labelConfig.styleSettings.borderWidth}
                        onChange={(e) => updateStyleSetting('borderWidth', parseInt(e.target.value))}
                        className="w-full px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-red-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Padding (Margin)</label>
                      <input
                        type="number"
                        min="0" /* 👈 ITO YUNG FIX PARA PWEDENG ZERO PADDING */
                        max="50"
                        value={labelConfig.styleSettings.padding}
                        onChange={(e) => updateStyleSetting('padding', parseInt(e.target.value) || 0)}
                        className="w-full px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-red-500"
                        title="Set to 0 for edge-to-edge printing"
                      />
                    </div>
                  </div>
                  
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Line Spacing</label>
                    <input
                      type="number"
                      min="12"
                      max="40"
                      value={labelConfig.styleSettings.lineSpacing}
                      onChange={(e) => updateStyleSetting('lineSpacing', parseInt(e.target.value))}
                      className="w-full px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-red-500"
                    />
                  </div>
                  
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Text Alignment</label>
                    <select
                      value={labelConfig.styleSettings.textAlign}
                      onChange={(e) => updateStyleSetting('textAlign', e.target.value)}
                      className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-red-500"
                    >
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Preview Panel */}
        <div className="col-span-8">
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 h-full flex flex-col">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center mr-3">
                  <span className="text-gray-600">👁️</span>
                </div>
                <h3 className="text-lg font-semibold text-gray-900">Live Preview</h3>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-sm text-gray-500">
                  {labelConfig.width} × {labelConfig.height} px
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={resetLayout}
                    className="px-2 py-1 bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700 border border-red-200 rounded text-xs font-bold transition-colors mr-2 flex items-center gap-1"
                    title="Reset all element positions to default"
                  >
                    ⌖ Reset Layout
                  </button>
                  <button
                    onClick={() => setLabelConfig(prev => ({ ...prev, width: prev.width * 1.1, height: prev.height * 1.1 }))}
                    className="p-1 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded"
                    title="Zoom In"
                  >
                    🔍+
                  </button>
                  <button
                    onClick={() => setLabelConfig(prev => ({ ...prev, width: Math.max(200, prev.width * 0.9), height: Math.max(150, prev.height * 0.9) }))}
                    className="p-1 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded"
                    title="Zoom Out"
                  >
                    🔍-
                  </button>
                </div>
              </div>
            </div>
            
            {/* Preview Container */}
            <div className="flex-1 flex items-center justify-center bg-gradient-to-br from-gray-50 to-gray-100 rounded-lg border-2 border-dashed border-gray-300 p-4">
              <div className="relative">
                <canvas
                  ref={canvasRef}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  onMouseLeave={handleMouseUp}
                  className={`max-w-full max-h-full bg-white shadow-xl ${dragState.isDragging ? 'cursor-grabbing' : 'cursor-default'}`}
                  style={{ 
                    maxWidth: '100%', 
                    maxHeight: '320px', // Pinipigilan nitong lumaki nang sobra sa screen
                    width: 'auto', 
                    height: 'auto',
                    objectFit: 'contain'
                  }}
                />
                {/* Ruler guides */}
                <div className="absolute -top-6 left-0 right-0 h-6 bg-blue-100 border-2 border-b-0 border-blue-300 rounded-t-lg flex items-center justify-center text-[11px] text-blue-800 font-bold shadow-sm">
                  Width: {Math.round((labelConfig.width / exportDPI) * 25.4)}mm ({labelConfig.width}px)
                </div>
                <div className="absolute -left-6 top-0 bottom-0 w-6 bg-blue-100 border-2 border-r-0 border-blue-300 rounded-l-lg flex items-center justify-center text-[11px] text-blue-800 font-bold shadow-sm">
                  {/* FIX: -rotate-90 para perpektong nakatayo ang text */}
                  <span className="-rotate-90 whitespace-nowrap">
                    Height: {Math.round((labelConfig.height / exportDPI) * 25.4)}mm ({labelConfig.height}px)
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="mt-6 flex gap-3 pt-4 border-t border-gray-200">
              <button
                onClick={() => {
                  setLabelConfig(prev => ({ ...prev, barcode: `SAMPLE-${Date.now()}` }))
                }}
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-medium transition-colors"
              >
                🎲 Random Barcode
              </button>
              
              <button
                onClick={() => {
                  const colors = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7', '#DDA0DD']
                  const randomColor = colors[Math.floor(Math.random() * colors.length)]
                  updateStyleSetting('backgroundColor', randomColor)
                }}
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-medium transition-colors"
              >
                🎨 Random Color
              </button>
              
              <button
                onClick={() => {
                  setLabelConfig(prev => ({ 
                    ...prev, 
                    qrCodeEnabled: true,
                    qrCode: `https://example.com/product/${prev.barcode || 'sample'}` 
                  }))
                }}
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-medium transition-colors"
              >
                🔳 Add QR Code
              </button>
              
              <button
                onClick={() => {
                  setLabelConfig(prev => ({ 
                    ...prev, 
                    photoEnabled: !prev.photoEnabled 
                  }))
                }}
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-medium transition-colors"
              >
                🖼️ Toggle Photo
              </button>

              <div className="flex-1"></div>

              <div className="flex gap-2">
                <button
                  onClick={handlePrintClick}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  🖨️ Print
                </button>
                <button
                  onClick={exportLabel}
                  className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  💾 Export
                </button>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>

    {/* Template Save Modal */}
    {showTemplateSave && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-96 max-w-[90vw]">
            <h3 className="text-lg font-semibold mb-4">Save Template</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Template Name</label>
                <input
                  type="text"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="Enter template name"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                <textarea
                  value={templateDescription}
                  onChange={(e) => setTemplateDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="Template description"
                  rows="3"
                />
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowTemplateSave(false)}
                  className="flex-1 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={saveTemplate}
                  className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                >
                  Save Template
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* 1. PRINT PREVIEW MODAL */}
      {showPrintModal && (
        <div className="fixed inset-0 bg-gray-900 bg-opacity-80 flex items-center justify-center z-40 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl p-6 w-[850px] max-w-[95vw] flex flex-col">
            <div className="flex justify-between items-center mb-4 border-b pb-3">
              <h2 className="text-xl font-bold flex items-center gap-2">
                🖨️ Print Preview
              </h2>
              {/* Wag payagang i-close habang nagge-generate o nagpi-print */}
              {(!isPrinting && !isPreparingPreview) && (
                <button onClick={() => setShowPrintModal(false)} className="text-gray-400 hover:text-red-500 font-bold text-lg">✕</button>
              )}
            </div>
            
            <div className="flex gap-6 h-[450px]">
              {/* KALIWA: Ang Scrollable Paper Preview */}
              <div className="flex-1 bg-gray-200 rounded-lg p-4 border-2 border-dashed border-gray-300 overflow-y-auto relative flex flex-col items-center gap-6 shadow-inner">
                {isPreparingPreview ? (
                  <div className="flex flex-col items-center justify-center h-full text-blue-600">
                    <span className="text-5xl animate-spin mb-4">⚙️</span>
                    <span className="font-bold text-lg animate-pulse">Generating All Labels...</span>
                    <span className="text-sm text-gray-500 mt-2">Please wait while we render your batch.</span>
                  </div>
                ) : (
                  previewImages.map((imgSrc, idx) => (
                    <div key={idx} className="relative group w-full flex justify-center">
                      <div className="absolute left-2 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 bg-gray-100 px-2 py-1 rounded shadow-sm">
                        Page {idx + 1}
                      </div>
                      <img 
                        src={imgSrc} 
                        alt={`Label Page ${idx + 1}`} 
                        className="max-w-[90%] object-contain shadow-md border bg-white transition-transform group-hover:scale-[1.02]"
                      />
                    </div>
                  ))
                )}
              </div>
              
              {/* KANAN: Print Details */}
              <div className="w-64 flex flex-col space-y-4">
                <div className="bg-blue-50 p-4 rounded-lg text-sm text-blue-900 border border-blue-100 shadow-sm">
                  <p className="mb-3"><strong className="text-blue-700 block text-xs uppercase tracking-wider">Selected Printer</strong><span className="text-base font-medium">{selectedPrinter}</span></p>
                  <p className="mb-3"><strong className="text-blue-700 block text-xs uppercase tracking-wider">Dimensions</strong><span>{labelConfig.width} × {labelConfig.height} px</span></p>
                  <p><strong className="text-blue-700 block text-xs uppercase tracking-wider">Total Copies</strong>
                    <span className="text-2xl font-bold text-blue-600">
                      {previewImages.length || (labelConfig.isSequenceEnabled ? (labelConfig.sequenceTotal - labelConfig.sequenceCurrent + 1) : 1)}
                    </span>
                  </p>
                </div>
                
                <div className="flex-1"></div>
                
                <button 
                  onClick={executePrint}
                  disabled={isPrinting || isPreparingPreview}
                  className={`w-full py-4 rounded-xl font-bold text-white transition-all shadow-md text-lg flex justify-center items-center gap-2
                    ${(isPrinting || isPreparingPreview) ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700 hover:shadow-lg hover:-translate-y-0.5'}
                  `}
                >
                  {isPrinting ? (
                    <><span className="animate-spin">⚙️</span> Printing...</>
                  ) : (
                    <>🖨️ Confirm Print</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. AUDIT TRAIL MODAL (Nasa Bottom-Right) */}
      {isPrinting && (
        <div className="fixed bottom-6 right-6 w-[400px] bg-gray-900 border border-gray-700 rounded-xl shadow-2xl overflow-hidden z-50 flex flex-col animate-fade-in-up">
          <div className="bg-gray-800 px-4 py-3 border-b border-gray-700 flex justify-between items-center shadow-sm">
            <span className="text-white font-bold text-sm flex items-center gap-2">
              <span className="animate-spin text-blue-400">⚙️</span> Print Audit Trail
            </span>
          </div>
          
          <div className="p-4 h-64 overflow-y-auto font-mono text-xs leading-relaxed flex flex-col justify-end">
            <div className="space-y-1.5 mt-auto">
              {auditLogs.map((log, index) => (
                <div key={index} className={`
                  border-b border-gray-800 pb-1
                  ${log.includes('✅') ? 'text-green-400' : 
                    log.includes('❌') ? 'text-red-400' : 
                    log.includes('⚠️') ? 'text-yellow-400' : 'text-blue-300'}
                `}>
                  {log}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}  
    </>
  )
}

export default LabelDesigner