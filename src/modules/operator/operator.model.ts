import mongoose, { Schema } from "mongoose";
import { IOperator, OperatorType,  } from "./operator.interface";


const operatorSchema = new  Schema<IOperator>(

   { userId:{
    type:String,
    required:true,
    unique:true,
    trim:true,


    },

     operatorType: {
      type: String,
      enum: ["Doctor", "Clinic"] satisfies OperatorType[],
      required: [true, "Operator type is required"],
    }, 

    name:{
        type:String,
        required:true,
        trim:true,
    },
    email:{
        type:String,
        required:true,
        unique:true,
        trim:true,
    },
    phone:{
        type:String,
        required:true,
        unique:true,
        trim:true,
    },
    profileImage:{
        type:String,
        default:"",
    }, 
    bio:{
        type:String,
        default:"",
    },
    address:{
        type:String,
        default:"",
},
city:{
    type:String,
    required:true,
    
},

country:{
    type:String,
    required:true,
    default:"Bangladesh",
   }, 

//    Doctor fields
   specialization:{
    type:String,
     required: function (this: IOperator) {
        return this.operatorType === "Doctor";
      },
   },

  

   experience:{
    type:Number,
    min: 0,
      required: function (this: IOperator) {
        return this.operatorType === "Doctor";
      },
   }, 
   consultationFee:{
    type:Number,
    min: 0,
      required: function (this: IOperator) {
        return this.operatorType === "Doctor";
      },
   }, 
   
   // Clinic fields
   clinicName:{
    type:String,
    required: function (this: IOperator) {
        return this.operatorType === "Clinic";
      },
   }, 

   services:{
    type:[String],
    default: [],
   }, 
   openHours:{
    type:String,
    default:"",
   }, 
   closeHours:{
    type:String,
    default:"",
   },

  //  // Verification
  //   registrationNumber: {
  //     type: String,
  //     required: [true, "Registration number is required"],
  //     trim: true,
  //   },

  //   verificationDocument: {
  //     type: String,
  //     default: "",
  //   },

  //   verificationStatus: {
  //     type: String,
  //     enum: ["Pending", "Approved", "Rejected"] satisfies VerificationStatus[],
  //     default: "Pending",
  //   },

  //   rejectionReason: {
  //     type: String,
  //     default: "",
  //   },

  //   isVerified: {
  //     type: Boolean,
  //     default: false,
  //   },

  //   isActive: {
  //     type: Boolean,
  //     default: true,
  //   },
  




} ,

{timestamps:true}

) 

export const Operator=mongoose.model<IOperator>("Operator",operatorSchema);


